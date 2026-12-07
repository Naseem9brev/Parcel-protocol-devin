import { WORLD_HEIGHT } from './config.js';
import { sound } from './audio.js';
import { resolveArtPath } from './phone-art.js';

const PANEL1_PRELOAD_SRC = 'assets/cinematic/panel1_lab_tube.webp';

export class OpeningCinematic {
  constructor() {
    this.panels = [];
    this.totalDuration = 24.5;
    this.images = new Map();
    this.failedIds = new Set();
    this.loaded = false;
    this.panel1Ready = false;
    this.lateWaitTimer = 0;
    this.waitingForNextPanel = false;
    this.loadingAnimTime = 0;
    this._loadPromise = null;
    this._requestedIds = new Set();
    this._panelAbort = null;
    this._panelFetchCount = 0;
    this._panelIdleWaiters = [];
    this._allPanelsWaiters = [];
    this.reset();
  }

  _loadImageDecoded(src, priority = 'auto', signal = null) {
    const resolved = resolveArtPath(src);
    const fallback = resolved !== src ? src : null;
    if (signal && typeof fetch === 'function' && typeof createImageBitmap === 'function') {
      const opts = { signal };
      if (priority === 'high' || priority === 'low') {
        opts.priority = priority;
      }
      const attemptFetch = (url, nextFallback) => fetch(url, opts)
        .then((res) => {
          if (res.ok) return res.blob();
          if (nextFallback && !signal.aborted) return attemptFetch(nextFallback, null);
          return null;
        })
        .then((blob) => {
          if (!blob || signal.aborted) return null;
          if (blob instanceof ImageBitmap) return blob;
          return createImageBitmap(blob);
        })
        .then((bitmap) => {
          if (!bitmap) return null;
          if (signal.aborted) {
            bitmap.close?.();
            return null;
          }
          return bitmap;
        })
        .catch(() => (nextFallback && !signal.aborted ? attemptFetch(nextFallback, null) : null));
      return attemptFetch(resolved, fallback);
    }
    return new Promise((resolve) => {
      const attempt = (url, nextFallback) => {
        const img = new Image();
        img.decoding = 'async';
        if (priority === 'high' || priority === 'low') {
          img.fetchPriority = priority;
        }
        img.onload = () => {
          const finish = () => resolve(img);
          if (typeof img.decode === 'function') {
            img.decode().then(finish, finish);
          } else {
            finish();
          }
        };
        img.onerror = () => {
          if (nextFallback) attempt(nextFallback, null);
          else resolve(null);
        };
        img.src = url;
      };
      attempt(resolved, fallback);
    });
  }

  load() {
    if (this.loaded) return Promise.resolve();
    if (this._loadPromise) return this._loadPromise;

    // Fetch panel metadata and decode preloaded panel 1 in parallel to remove a full RTT.
    const jsonPromise = fetch('assets/cinematic/cinematic_panels.json').then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to load cinematic_panels.json: ${res.status}`);
      }
      return res.json();
    });
    const panel1ImgPromise = this._loadImageDecoded(PANEL1_PRELOAD_SRC, 'high');

    this._loadPromise = (async () => {
      const data = await jsonPromise;
      this.totalDuration = Number(data.total_s) || 24.5;

      let cursor = 0;
      this.panels = (data.panels || []).map((p, idx) => {
        const dur = Number(p.duration_s) || 3.5;
        const start = Number.isFinite(p.start_s) ? p.start_s : cursor;
        cursor = start + dur;
        const filename = String(p.image || '').replace(/^webp\//, '');
        return {
          index: idx,
          id: p.id,
          title: p.title || `Panel ${idx + 1}`,
          caption: p.caption || '',
          motion: p.motion || '',
          sfx: p.sfx || '',
          src: `assets/cinematic/${filename}`,
          start,
          duration: dur,
          end: start + dur
        };
      });

      if (this.panels.length > 0) {
        this.totalDuration = this.panels[this.panels.length - 1].end;
      }

      this._streamStarted = false;
      this._streamAllowed = false;
      this._loadPanel = (p, priority = 'low') => {
        if (!p || this.images.has(p.id)) return Promise.resolve();
        if (!this._panelAbort || this._panelAbort.signal.aborted) {
          this._panelAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
        }
        const abortCtrl = this._panelAbort;
        const signal = abortCtrl ? abortCtrl.signal : null;
        this._panelFetchCount += 1;
        return this._loadImageDecoded(p.src, priority, signal).then((img) => {
          if (img) {
            this.images.set(p.id, img);
          } else if (!signal?.aborted) {
            this.failedIds.add(p.id);
          } else if (this._panelAbort === abortCtrl) {
            this._requestedIds.delete(p.id);
          }
        }).finally(() => {
          this._panelFetchCount = Math.max(0, this._panelFetchCount - 1);
          if (this._panelFetchCount === 0) {
            this._resolvePanelIdleWaiters();
          }
          if (this._allPanelsSettled()) {
            this._resolveAllPanelsWaiters();
          }
        });
      };

      // Wait for panel 1 to load and decode up front; panels 2–7 stream once panel 1 starts.
      if (this.panels.length > 0) {
        const first = this.panels[0];
        if (first.src === PANEL1_PRELOAD_SRC) {
          const img = await panel1ImgPromise;
          if (img) this.images.set(first.id, img);
          else this.failedIds.add(first.id);
        } else {
          await this._loadPanel(first, 'high');
        }
      }
      this.panel1Ready = true;
      this.loaded = true;
    })().catch((err) => {
      this._loadPromise = null;
      throw err;
    });

    return this._loadPromise;
  }

  allowStreamRemaining() {
    this._streamAllowed = true;
    if (this.panel1Ready && !this.finished) {
      this.streamRemainingPanels();
    }
  }

  streamRemainingPanels() {
    if (this.finished || this.panels.length <= 1) return;
    const current = this.getActivePanel();
    if (!current) return;
    // Wait 0.5 s into each panel so an immediate Skip fetches no next-panel bytes;
    // leaves 3.0 s of lead time on 3.5 s panels (~0.8-1.3 s at 400 kbps).
    if (this.time < current.start + 0.5) return;
    const nextPanel = this.panels[current.index + 1];
    if (!nextPanel || this.images.has(nextPanel.id) || this._requestedIds.has(nextPanel.id)) return;
    this._requestedIds.add(nextPanel.id);
    this._loadPanel(nextPanel, 'high');
  }

  reset() {
    this.time = 0;
    this.finished = false;
    this._lastPanelIdx = -1;
    this.lateWaitTimer = 0;
    this.waitingForNextPanel = false;
    this.loadingAnimTime = 0;
    if (this._requestedIds) {
      for (const id of [...this._requestedIds]) {
        if (!this.images.has(id)) this._requestedIds.delete(id);
      }
    }
    this.failedIds.clear();
  }

  _allPanelsSettled() {
    if (this.finished) return true;
    if (!this.loaded || this.panels.length === 0) return false;
    return this.panels.every((p) => this.images.has(p.id) || this.failedIds.has(p.id));
  }

  _resolveAllPanelsWaiters() {
    if (!this._allPanelsWaiters.length) return;
    const waiters = this._allPanelsWaiters;
    this._allPanelsWaiters = [];
    for (const resolve of waiters) resolve();
  }

  waitForAllPanelsOrSkip() {
    if (this._allPanelsSettled()) return Promise.resolve();
    return new Promise((resolve) => {
      this._allPanelsWaiters.push(resolve);
    });
  }

  _resolvePanelIdleWaiters() {
    if (!this._panelIdleWaiters.length) return;
    const waiters = this._panelIdleWaiters;
    this._panelIdleWaiters = [];
    for (const resolve of waiters) resolve();
  }

  waitForPanelIdle() {
    if (this.finished || this._panelFetchCount === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this._panelIdleWaiters.push(resolve);
    });
  }

  skip() {
    this.finished = true;
    this.time = this.totalDuration;
    this.waitingForNextPanel = false;
    this._panelAbort?.abort();
    this._panelAbort = null;
    if (this._requestedIds) {
      for (const id of [...this._requestedIds]) {
        if (!this.images.has(id)) this._requestedIds.delete(id);
      }
    }
    this._resolvePanelIdleWaiters();
    this._resolveAllPanelsWaiters();
  }

  update(dt) {
    if (this.finished) return;
    this.loadingAnimTime += dt;

    // Hold on loading state until panel 1 has decoded; its 3.5s only starts once art shows.
    if (!this.panel1Ready || this.panels.length === 0) return;

    this.streamRemainingPanels();

    const current = this.getActivePanel();
    const nextTime = this.time + dt;

    if (current && nextTime >= current.end) {
      const nextPanel = this.panels[current.index + 1];
      if (nextPanel && !this.images.has(nextPanel.id)) {
        if (!this._requestedIds.has(nextPanel.id) && this._loadPanel) {
          this._requestedIds.add(nextPanel.id);
          this._loadPanel(nextPanel, 'high');
        }
        // Hold current panel with a small loading pip while the next panel is still downloading;
        // never end the film early while a panel is still in flight (Skip stays live throughout).
        this.waitingForNextPanel = true;
        this.lateWaitTimer += dt;
        if (this.failedIds.has(nextPanel.id)) {
          this.waitingForNextPanel = false;
          this.finished = true;
          this._resolvePanelIdleWaiters();
          this._resolveAllPanelsWaiters();
        }
        return;
      }
    }

    this.waitingForNextPanel = false;
    this.lateWaitTimer = 0;
    this.time = nextTime;

    const active = this.getActivePanel();
    if (active && active.index !== this._lastPanelIdx) {
      this._lastPanelIdx = active.index;
      this._playPanelSfx(active.id);
    }

    if (this.time >= this.totalDuration) {
      this.finished = true;
      this._resolvePanelIdleWaiters();
      this._resolveAllPanelsWaiters();
    }
  }

  _playPanelSfx(id) {
    if (id === 'alt_birth') sound.collect();
    else if (id === 'panel2_first_fix') sound.wrench();
    else if (id === 'panel3_cheer') sound.deliver();
    else if (id === 'panel5_bug_escapes') sound.alarm();
    else if (id === 'panel6_run') sound.jump();
  }

  getActivePanel() {
    if (!this.panel1Ready || this.panels.length === 0) return null;
    return this.panels.find((p) => this.time >= p.start && this.time < p.end) || this.panels[this.panels.length - 1];
  }

  getCaption() {
    if (!this.panel1Ready) return 'Loading opening story...';
    const p = this.getActivePanel();
    return p ? p.caption : '';
  }

  getBadge() {
    if (!this.panel1Ready) return 'LOADING...';
    const p = this.getActivePanel();
    if (!p) return 'LOADING...';
    return `${p.title} (${p.index + 1} / ${this.panels.length})`;
  }

  getProgress() {
    if (!this.panel1Ready) return 0;
    return Math.min(1, Math.max(0, this.time / Math.max(0.1, this.totalDuration)));
  }

  render(ctx, viewW, viewH) {
    const scale = viewH / WORLD_HEIGHT;
    const worldW = viewW / scale;

    ctx.save();
    ctx.scale(scale, scale);

    ctx.fillStyle = '#18141d';
    ctx.fillRect(0, 0, worldW, WORLD_HEIGHT);

    // 16:9 comic frame centered in viewport
    const isPortrait = viewH > viewW;
    const maxW = worldW - (isPortrait ? 28 : 48);
    const maxH = isPortrait ? 310 : 365;
    let frameW = maxW;
    let frameH = frameW * (9 / 16);
    if (frameH > maxH) {
      frameH = maxH;
      frameW = frameH * (16 / 9);
    }
    const frameX = (worldW - frameW) * 0.5;
    const frameY = isPortrait ? Math.max(76, (WORLD_HEIGHT - 220 - frameH) * 0.5) : 58;

    const active = this.getActivePanel();
    if (!active) {
      // Clean loading state before panel 1 decodes (no counter/caption/timer over blank art)
      ctx.fillStyle = '#221c2a';
      ctx.fillRect(frameX, frameY, frameW, frameH);
      ctx.strokeStyle = 'rgba(252, 246, 234, 0.25)';
      ctx.lineWidth = 3;
      ctx.strokeRect(frameX, frameY, frameW, frameH);

      const cx = frameX + frameW * 0.5;
      const cy = frameY + frameH * 0.5;
      for (let i = 0; i < 3; i += 1) {
        const phase = (this.loadingAnimTime * 4 - i * 0.6) % (Math.PI * 2);
        const alpha = 0.3 + 0.7 * Math.max(0, Math.sin(phase));
        ctx.fillStyle = `rgba(45, 212, 191, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(cx + (i - 1) * 20, cy, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const localT = Math.min(1, Math.max(0, (this.time - active.start) / Math.max(0.1, active.duration)));

    ctx.save();
    ctx.beginPath();
    ctx.rect(frameX, frameY, frameW, frameH);
    ctx.clip();

    // Subtle per-panel motion (slow push-in, whip pan, or bug shake)
    let zoom = 1.0 + localT * 0.045;
    let panX = 0;
    let panY = 0;
    if (active.id === 'panel5_bug_escapes') {
      const shake = Math.sin(this.time * 42) * (1 - localT) * 5;
      panX = shake;
      panY = shake * 0.6;
    } else if (active.id === 'panel6_run') {
      zoom = 1.04;
      panX = -14 + localT * 28;
    }

    const img = this.images.get(active.id);
    if (img) {
      const drawW = frameW * zoom;
      const drawH = frameH * zoom;
      const drawX = frameX - (drawW - frameW) * 0.5 + panX;
      const drawY = frameY - (drawH - frameH) * 0.5 + panY;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    }

    // 0.35s crossfade / birth flash transition at panel start
    if (localT < 0.12) {
      const alpha = 1 - localT / 0.12;
      ctx.fillStyle = active.id === 'alt_birth'
        ? `rgba(255, 255, 255, ${alpha * 0.85})`
        : `rgba(24, 20, 29, ${alpha * 0.7})`;
      ctx.fillRect(frameX, frameY, frameW, frameH);
    }

    // Small loading pip when holding current panel for a late streaming panel
    if (this.waitingForNextPanel) {
      const pipX = frameX + frameW - 38;
      const pipY = frameY + frameH - 20;
      ctx.fillStyle = 'rgba(24, 20, 29, 0.72)';
      ctx.beginPath();
      ctx.roundRect(pipX - 22, pipY - 10, 44, 20, 10);
      ctx.fill();
      for (let i = 0; i < 3; i += 1) {
        const phase = (this.loadingAnimTime * 5 - i * 0.7) % (Math.PI * 2);
        const alpha = 0.3 + 0.7 * Math.max(0, Math.sin(phase));
        ctx.fillStyle = `rgba(252, 246, 234, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pipX + (i - 1) * 10, pipY, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Inked comic border
    ctx.strokeStyle = '#fcf6ea';
    ctx.lineWidth = 6;
    ctx.strokeRect(frameX, frameY, frameW, frameH);

    ctx.restore();
  }
}
