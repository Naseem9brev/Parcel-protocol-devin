import { SF_PALETTE } from './config.js';
import { resolveArtPath, resolveDrawnArt } from './phone-art.js';

const OTTER_STATE_ANIM = {
  run: 'run',
  jump: 'jump',
  fall: 'fall',
  vault: 'vault',
  bounce: 'bounce',
  ledge_hang: 'hang',
  ledge_pull: 'pullup',
  swing: 'swing',
  fast_drop: 'fastdrop',
  stumble: 'stumble',
  delivered: 'celebrate',
  caught: 'caught'
};

function makeOffscreenCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export class GameRenderer {
  constructor() {
    this.particles = [];
    this.popups = [];
    this.shake = 0;
    this.engineerAtlas = null;
    this.engineerImg = null;
    this.engineerAnim = 'idle';
    this.engineerAnimTime = 0;
    this.propsAtlas = null;
    this.propsImg = null;
    this.skylineFarImg = null;
    this.skylineMidImg = null;
    this.spritesAtlas = null;
    this.spriteImgs = new Map();
    this._deferredOtterEntries = [];
    this.cityImgCache = new Map();
    this.activeCity = null;
    this._skyGradCache = null;
    this._farSkylineCache = new Map();
    this._midSkylineCache = new Map();
    this._fogTileCache = new Map();
    this._roofTileCache = new Map();
    this._propsRoofTiles = null;
    this._scaledSpriteCache = new WeakMap();
    this._spriteSheetScales = new WeakMap();
    this._spriteBlobs = new WeakMap();
    this._spritePendingBitmaps = new WeakMap();
    this._spriteWarmPromises = new WeakMap();
    this._spriteWarmLatest = new WeakMap();
    this._spriteWarmSeq = 0;
    this._gpuWarmQueue = [];
    this._gpuWarmed = new WeakSet();
    this._openingWarmPromises = [];
    this._orientationWarmToken = 0;
    this._wideDecorCache = new Map();
    this._deliveryBannerWidthCache = new Map();
    this._filmGate = null;
    this._bgInFlight = 0;
    this._bgQueue = [];
  }

  setFilmGate(gate) {
    this._filmGate = gate;
  }

  releaseFilmGate() {
    this._filmGate = null;
    const waiters = this._bgQueue;
    this._bgQueue = [];
    for (const next of waiters) next(false);
  }

  _bgConcurrencyLimit() {
    if (!this._filmGate?.isActive()) return Infinity;
    return typeof this._filmGate.maxInFlight === 'function' ? this._filmGate.maxInFlight() : 1;
  }

  _drainBgQueue() {
    while (this._bgQueue.length > 0) {
      const filmActive = !!this._filmGate?.isActive();
      if (filmActive) {
        if (this._bgInFlight >= this._bgConcurrencyLimit()) break;
        this._bgInFlight += 1;
        const next = this._bgQueue.shift();
        next(true);
      } else {
        const next = this._bgQueue.shift();
        next(false);
      }
    }
  }

  async _loadImage(src, priority = 'auto') {
    const resolved = resolveArtPath(src);
    const fallback = resolved !== src ? src : null;
    const loadImg = (effectivePriority) => new Promise((resolve) => {
      const attempt = (url, nextFallback) => {
        const img = new Image();
        if (effectivePriority === 'high' || effectivePriority === 'low') {
          img.fetchPriority = effectivePriority;
        }
        img.onload = () => resolve(img);
        img.onerror = () => {
          if (nextFallback) attempt(nextFallback, null);
          else resolve(null);
        };
        img.src = url;
      };
      attempt(resolved, fallback);
    });

    const gated = priority === 'low' && this._filmGate?.isActive();
    if (gated) {
      let holdsBgSlot = false;
      if (this._bgInFlight >= this._bgConcurrencyLimit()) {
        holdsBgSlot = await new Promise((resolve) => this._bgQueue.push(resolve));
      } else {
        this._bgInFlight += 1;
        holdsBgSlot = true;
      }
      try {
        if (this._filmGate?.isActive()) {
          await this._filmGate.waitForPanelIdle();
        }
        const effectivePriority = this._filmGate?.isActive() ? priority : 'auto';
        return await loadImg(effectivePriority);
      } finally {
        if (holdsBgSlot) {
          this._bgInFlight = Math.max(0, this._bgInFlight - 1);
          this._drainBgQueue();
        }
      }
    }
    return loadImg(priority);
  }

  async _loadSpriteBlob(src, priority = 'auto') {
    if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') {
      return this._loadImage(src, priority);
    }
    const resolved = resolveArtPath(src);
    const urls = resolved !== src ? [resolved, src] : [src];
    const fetchBlob = async (effectivePriority) => {
      const opts = (effectivePriority === 'high' || effectivePriority === 'low')
        ? { priority: effectivePriority }
        : undefined;
      for (const url of urls) {
        try {
          const res = await fetch(url, opts);
          if (!res.ok) continue;
          const blob = await res.blob();
          const base = await createImageBitmap(blob);
          const handle = {
            naturalWidth: base.width,
            naturalHeight: base.height,
            width: base.width,
            height: base.height,
            _isSpriteHandle: true
          };
          this._spriteBlobs.set(handle, blob);
          this._spritePendingBitmaps.set(handle, base);
          return handle;
        } catch {}
      }
      return null;
    };

    const gated = priority === 'low' && this._filmGate?.isActive();
    let result = null;
    if (gated) {
      let holdsBgSlot = false;
      if (this._bgInFlight >= this._bgConcurrencyLimit()) {
        holdsBgSlot = await new Promise((resolve) => this._bgQueue.push(resolve));
      } else {
        this._bgInFlight += 1;
        holdsBgSlot = true;
      }
      try {
        if (this._filmGate?.isActive()) {
          await this._filmGate.waitForPanelIdle();
        }
        const effectivePriority = this._filmGate?.isActive() ? priority : 'auto';
        result = await fetchBlob(effectivePriority);
      } finally {
        if (holdsBgSlot) {
          this._bgInFlight = Math.max(0, this._bgInFlight - 1);
          this._drainBgQueue();
        }
      }
    } else {
      result = await fetchBlob(priority);
    }
    return result || this._loadImage(src, priority);
  }

  async loadAssets(onProgress, priority = 'auto') {
    this._deferredStarted = false;
    let total = 2; // propsAtlas + propsImg (sprite jobs added once sprites/atlas.json loads; city skylines load lazily per picked city)
    let done = 0;
    const tick = () => {
      done += 1;
      onProgress?.(Math.min(1, done / Math.max(1, total)));
    };
    const openingSpritePreloads = new Map([
      ['otter_run.webp', this._loadSpriteBlob('assets/sprites/otter_run.webp', priority)],
      ['otter_jump.webp', this._loadSpriteBlob('assets/sprites/otter_jump.webp', priority)],
      ['bug_run.webp', this._loadSpriteBlob('assets/sprites/bug_run.webp', priority)]
    ]);
    const propsImgPromise = this._loadImage('assets/props/atlas.webp', priority);
    await Promise.all([
      (async () => {
        try {
          const res = await fetch('assets/props/atlas.json');
          tick();
          if (!res.ok) {
            tick();
            return;
          }
          this.propsAtlas = await res.json();
          const imgName = this.propsAtlas.image || 'atlas.webp';
          this.propsImg = imgName === 'atlas.webp'
            ? await propsImgPromise
            : await this._loadImage(`assets/props/${imgName}`);
          tick();
        } catch {
          tick();
        }
      })(),
      (async () => {
        try {
          const res = await fetch('assets/sprites/atlas.json');
          if (!res.ok) return;
          this.spritesAtlas = await res.json();
          const otterEntries = Object.entries(this.spritesAtlas?.otter?.animations || {});
          const bugEntries = Object.entries(this.spritesAtlas?.bug?.animations || {});
          // Minimum Stage A opening gate: only animations visible at run start gate launch.
          // Everything else (stumble, vault, bounce, Bug tackle/idle, caught, Stages B-D, Priya)
          // loads in strict gameplay priority order as soon as play starts.
          const openingOtterAnims = new Set(['run', 'jump']);
          const openingBugAnims = new Set(['run']);
          const criticalOtter = [];
          const criticalBug = [];
          this._deferredEntries = [];
          for (const entry of otterEntries) {
            if (openingOtterAnims.has(entry[0])) criticalOtter.push(entry);
            else this._deferredEntries.push({ who: 'otter', key: entry[0], def: entry[1] });
          }
          for (const entry of bugEntries) {
            if (openingBugAnims.has(entry[0])) criticalBug.push(entry);
            else this._deferredEntries.push({ who: 'bug', key: entry[0], def: entry[1] });
          }
          total += criticalOtter.length + criticalBug.length;
          onProgress?.(Math.min(1, done / Math.max(1, total)));
          const loadOpeningSprite = (file) =>
            openingSpritePreloads.get(file) || this._loadSpriteBlob(`assets/sprites/${file}`, priority);
          const jobs = [];
          this._openingWarmPromises = [];
          for (const [k, def] of criticalOtter) {
            jobs.push(
              loadOpeningSprite(def.file).then(async (img) => {
                if (img) {
                  await this._warmAndRegisterSprite(`otter:${k}`, img, 'otter');
                }
                tick();
              })
            );
          }
          for (const [k, def] of criticalBug) {
            jobs.push(
              loadOpeningSprite(def.file).then(async (img) => {
                if (img) {
                  await this._warmAndRegisterSprite(`bug:${k}`, img, 'bug');
                }
                tick();
              })
            );
          }
          await Promise.all(jobs);
        } catch {}
      })()
    ]);
    onProgress?.(1);
  }

  async loadCityAssets(city, priority = 'auto', onProgress = null, waitForCityDirArt = null) {
    this.activeCity = city;
    const urls = [];
    if (city?.assets?.skylineFar) urls.push(city.assets.skylineFar);
    if (city?.assets?.skylineMid) urls.push(city.assets.skylineMid);
    for (const url of Object.values(city?.assets?.props || {})) {
      if (url) urls.push(url);
    }
    let abortedCityDir = false;
    const pending = urls.filter((u) => !this.cityImgCache.has(u));
    if (pending.length > 0) {
      let done = 0;
      const loadUrl = async (url, effectivePriority) => {
        const img = await this._loadImage(url, effectivePriority);
        this.cityImgCache.set(url, img);
        done += 1;
        onProgress?.(done / pending.length);
      };
      const sharedUrls = waitForCityDirArt
        ? pending.filter((u) => !u.startsWith('assets/cities/'))
        : pending;
      const cityDirUrls = waitForCityDirArt
        ? pending.filter((u) => u.startsWith('assets/cities/'))
        : [];
      await Promise.all([
        Promise.all(sharedUrls.map((url) => loadUrl(url, priority))),
        (async () => {
          if (cityDirUrls.length === 0) return;
          const shouldContinue = await waitForCityDirArt();
          if (shouldContinue === false) {
            abortedCityDir = true;
            return;
          }
          await Promise.all(cityDirUrls.map((url) => loadUrl(url, 'auto')));
        })()
      ]);
    } else {
      onProgress?.(1);
    }
    if (city?.id === 'sf') {
      if (city.assets?.skylineFar) this.skylineFarImg = this.cityImgCache.get(city.assets.skylineFar) || this.skylineFarImg;
      if (city.assets?.skylineMid) this.skylineMidImg = this.cityImgCache.get(city.assets.skylineMid) || this.skylineMidImg;
    }
    if (city?.id && !abortedCityDir) {
      if (!this.loadedCityIds) this.loadedCityIds = new Set();
      this.loadedCityIds.add(city.id);
      this._roofTileCache.delete(city.id);
    }
  }

  _getBakedFarSkyline(farImg, skyStops, skyKey) {
    if (!farImg) return null;
    const iw = farImg.naturalWidth || farImg.width || 4096;
    const ih = farImg.naturalHeight || farImg.height || 320;
    const bakeW = iw <= 2048 ? Math.max(1024, iw) : 4096;
    const bakeH = ih <= 160 ? Math.max(160, ih) : 320;
    const cacheKey = `${skyKey}:${farImg.src || ''}:${bakeW}x${bakeH}`;
    const cached = this._farSkylineCache.get(cacheKey);
    if (cached) return cached;
    const canvas = makeOffscreenCanvas(bakeW, bakeH);
    if (!canvas) return farImg;
    // Opaque offscreen canvas with the y=120..440 vertical sky gradient pre-composited behind the far skyline
    const octx = canvas.getContext('2d', { alpha: false });
    if (!octx) return farImg;
    const gradScaleY = bakeH / 320;
    const grad = octx.createLinearGradient(0, -120 * gradScaleY, 0, 600 * gradScaleY);
    if (Array.isArray(skyStops) && skyStops.length >= 2) {
      for (const st of skyStops) {
        const t = Math.max(0, Math.min(1, (st.y ?? 0) / 720));
        grad.addColorStop(t, st.color);
      }
    } else {
      grad.addColorStop(0, '#58B6A5');
      grad.addColorStop(0.55, '#8FD4C8');
      grad.addColorStop(1, '#A8D8CE');
    }
    octx.fillStyle = grad;
    octx.fillRect(0, 0, bakeW, bakeH);
    octx.drawImage(farImg, 0, 0, iw, ih, 0, 0, bakeW, bakeH);
    this._farSkylineCache.set(cacheKey, canvas);
    return canvas;
  }

  _isPortrait() {
    if (typeof this._lastIsPortrait === 'boolean') return this._lastIsPortrait;
    return typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
  }

  _getOtterScale(isPortrait = this._isPortrait()) {
    return isPortrait ? 0.88 : 0.62;
  }

  _getBugScale(isPortrait = this._isPortrait()) {
    return isPortrait ? 0.62 : 0.50;
  }

  _getEngineerScale() {
    const frameW = this.engineerAtlas?.frameWidth || 288;
    return 72 / frameW;
  }

  _enqueueGpuWarm(surface) {
    if (!surface || this._gpuWarmed.has(surface)) return;
    if (!this._gpuWarmQueue.includes(surface)) {
      this._gpuWarmQueue.push(surface);
    }
  }

  async _warmSpriteBitmap(img, scale) {
    if (!img) return null;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;
    const needsScale = Math.abs(scale - 1) >= 0.01;
    const targetScale = needsScale ? scale : 1;
    const existing = this._scaledSpriteCache.get(img);
    if (existing && Math.abs(existing.scale - targetScale) < 0.001) {
      const surf = existing.surface;
      if (surf && (surf.width || 0) > 0 && (surf.height || 0) > 0) {
        this._enqueueGpuWarm(surf);
        return surf;
      }
    }
    const inflight = this._spriteWarmPromises.get(img);
    if (inflight && Math.abs(inflight.scale - targetScale) < 0.001) {
      return inflight.promise;
    }

    const sw = needsScale ? Math.max(1, Math.round(iw * scale)) : iw;
    const sh = needsScale ? Math.max(1, Math.round(ih * scale)) : ih;
    const seq = ++this._spriteWarmSeq;
    this._spriteWarmLatest.set(img, seq);

    const promise = (async () => {
      let surface = null;
      let surfaceScale = targetScale;
      const pending = this._spritePendingBitmaps.get(img);
      if (pending) this._spritePendingBitmaps.delete(img);
      if (!needsScale && pending) {
        surface = pending;
      } else {
        if (typeof createImageBitmap === 'function') {
          try {
            const blob = this._spriteBlobs.get(img);
            const source = blob || (img._isSpriteHandle ? null : img);
            if (source) {
              surface = needsScale
                ? await createImageBitmap(source, { resizeWidth: sw, resizeHeight: sh, resizeQuality: 'high' })
                : await createImageBitmap(source);
            }
          } catch {
            surface = null;
          }
        }
        if (surface) {
          if (pending && typeof pending.close === 'function') {
            try { pending.close(); } catch {}
          }
        } else if (pending) {
          surface = pending;
          surfaceScale = 1;
        }
      }
      if (!surface && !img._isSpriteHandle) {
        if (typeof img.decode === 'function') {
          try { await img.decode(); } catch {}
        }
        const canvas = makeOffscreenCanvas(sw, sh);
        if (canvas) {
          const octx = canvas.getContext('2d');
          if (octx) {
            octx.drawImage(img, 0, 0, iw, ih, 0, 0, sw, sh);
            surface = canvas;
          }
        }
      }
      if (!surface) return null;

      if (this._spriteWarmLatest.get(img) !== seq) {
        if (surface !== img && typeof surface.close === 'function') {
          try { surface.close(); } catch {}
        }
        return this._scaledSpriteCache.get(img)?.surface || null;
      }

      const prev = this._scaledSpriteCache.get(img);
      if (prev && prev.surface && prev.surface !== surface) {
        const qIdx = this._gpuWarmQueue.indexOf(prev.surface);
        if (qIdx !== -1) this._gpuWarmQueue.splice(qIdx, 1);
        if (prev.surface !== img && typeof prev.surface.close === 'function') {
          try { prev.surface.close(); } catch {}
        }
      }
      this._scaledSpriteCache.set(img, { scale: surfaceScale, surface });
      this._enqueueGpuWarm(surface);
      return surface;
    })();

    this._spriteWarmPromises.set(img, { scale: targetScale, promise });
    try {
      return await promise;
    } finally {
      const cur = this._spriteWarmPromises.get(img);
      if (cur && cur.promise === promise) {
        this._spriteWarmPromises.delete(img);
      }
    }
  }

  _flushGpuWarmQueue(ctx, camY, maxPerFrame = 1) {
    if (!this._gpuWarmQueue || this._gpuWarmQueue.length === 0) return;
    let warmed = 0;
    const drawY = Math.floor(camY) + 1;
    while (warmed < maxPerFrame && this._gpuWarmQueue.length > 0) {
      const surface = this._gpuWarmQueue.shift();
      if (!surface || this._gpuWarmed.has(surface)) continue;
      const sw = surface.width || 0;
      const sh = surface.height || 0;
      if (sw <= 0 || sh <= 0) continue;
      // Draw 1x1 texel before the opaque sky overwrites it in the same frame so Skia
      // uploads and caches the decoded bitmap on the actual Canvas 2D draw path off hot frames.
      ctx.save();
      ctx.globalAlpha = 0.01;
      ctx.drawImage(surface, 0, 0, 1, 1, 0, drawY, 1, 1);
      ctx.restore();
      this._gpuWarmed.add(surface);
      warmed += 1;
    }
  }

  _getSheetScale(img) {
    return (img && this._spriteSheetScales.get(img)) || 1;
  }

  async _loadDrawnSprite(origSrc) {
    const drawn = resolveDrawnArt(origSrc);
    if (drawn?.file) {
      const drawnImg = await this._loadSpriteBlob(drawn.file);
      if (drawnImg) {
        this._spriteSheetScales.set(drawnImg, drawn.sheetScale || 1);
        return drawnImg;
      }
    }
    const img = await this._loadSpriteBlob(origSrc);
    if (img) this._spriteSheetScales.set(img, 1);
    return img;
  }

  async _warmAndRegisterSprite(mapKey, img, who) {
    const sheetScale = this._getSheetScale(img);
    let warmed = null;
    while (true) {
      const token = this._orientationWarmToken;
      const isPortrait = this._isPortrait();
      const baseScale = who === 'bug' ? this._getBugScale(isPortrait) : this._getOtterScale(isPortrait);
      const imgScale = baseScale / sheetScale;
      warmed = await this._warmSpriteBitmap(img, imgScale);
      if (token === this._orientationWarmToken && isPortrait === this._isPortrait()) break;
    }
    const usable = warmed || this._scaledSpriteCache.get(img)?.surface || null;
    if (usable || !img._isSpriteHandle) {
      this.spriteImgs.set(mapKey, img);
    }
    return usable;
  }

  _rewarmSpritesForOrientation(isPortrait) {
    const token = ++this._orientationWarmToken;
    const otterScale = this._getOtterScale(isPortrait);
    const bugScale = this._getBugScale(isPortrait);
    const entries = [...this.spriteImgs.entries()];
    (async () => {
      for (const [key, img] of entries) {
        if (token !== this._orientationWarmToken) return;
        const baseScale = key.startsWith('bug:') ? bugScale : otterScale;
        const imgScale = baseScale / this._getSheetScale(img);
        await this._warmSpriteBitmap(img, imgScale);
        await new Promise((r) => setTimeout(r, 16));
      }
    })();
  }

  _getScaledSprite(img, scale) {
    if (!img) return null;
    const needsScale = Math.abs(scale - 1) >= 0.01;
    const targetScale = needsScale ? scale : 1;
    const cached = this._scaledSpriteCache.get(img);
    if (cached && cached.surface && (cached.surface.width || 0) > 0 && (cached.surface.height || 0) > 0) {
      if (Math.abs(cached.scale - targetScale) < 0.001 || img._isSpriteHandle) {
        return cached.surface;
      }
    }
    if (img._isSpriteHandle || !needsScale) return null;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;
    const sw = Math.max(1, Math.round(iw * scale));
    const sh = Math.max(1, Math.round(ih * scale));
    const canvas = makeOffscreenCanvas(sw, sh);
    if (!canvas) return null;
    const octx = canvas.getContext('2d');
    if (!octx) return null;
    octx.drawImage(img, 0, 0, iw, ih, 0, 0, sw, sh);
    this._scaledSpriteCache.set(img, { scale: targetScale, surface: canvas });
    return canvas;
  }

  _getBakedMidSkyline(midImg, skyStops, skyKey) {
    if (!midImg) return null;
    const cacheKey = `${skyKey}:${midImg.src || ''}`;
    const cached = this._midSkylineCache.get(cacheKey);
    if (cached) return cached;
    const tileW = 1024;
    const tileH = 360;
    const splitY = 140; // world y=300..440 overlaps far skyline; y=440..660 has only sky behind it
    const botH = tileH - splitY; // 220px
    const full = makeOffscreenCanvas(tileW, tileH);
    const topC = makeOffscreenCanvas(tileW, splitY);
    const botC = makeOffscreenCanvas(tileW, botH);
    if (!full || !topC || !botC) return null;
    const fctx = full.getContext('2d');
    const tctx = topC.getContext('2d');
    const bctx = botC.getContext('2d', { alpha: false });
    if (!fctx || !tctx || !bctx) return null;

    // Pre-composite the two offset mid-skyline copies (offsetB behind offsetA, fixed 194.56px phase shift)
    const phaseShift = 512 * 0.38; // 194.56px
    fctx.drawImage(midImg, phaseShift - tileW, 0, tileW, tileH);
    fctx.drawImage(midImg, phaseShift, 0, tileW, tileH);
    fctx.drawImage(midImg, 0, 0, tileW, tileH);

    // Top 140px keeps transparency so far skyline shows behind it
    tctx.drawImage(full, 0, 0, tileW, splitY, 0, 0, tileW, splitY);

    // Bottom 220px is 100% opaque with the y=440..660 vertical sky gradient baked behind it
    const grad = bctx.createLinearGradient(0, -440, 0, 280);
    if (Array.isArray(skyStops) && skyStops.length >= 2) {
      for (const st of skyStops) {
        const t = Math.max(0, Math.min(1, (st.y ?? 0) / 720));
        grad.addColorStop(t, st.color);
      }
    } else {
      grad.addColorStop(0, '#58B6A5');
      grad.addColorStop(0.55, '#8FD4C8');
      grad.addColorStop(1, '#A8D8CE');
    }
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, tileW, botH);
    bctx.drawImage(full, 0, splitY, tileW, botH, 0, 0, tileW, botH);

    const entry = { top: topC, bot: botC, splitY, botH };
    this._midSkylineCache.set(cacheKey, entry);
    return entry;
  }

  _getBakedFogTile(color) {
    const cached = this._fogTileCache.get(color);
    if (cached) return cached;
    const tileW = 520;
    const tileH = 100;
    const canvas = makeOffscreenCanvas(tileW, tileH);
    if (!canvas) return null;
    const octx = canvas.getContext('2d');
    if (!octx) return null;
    octx.fillStyle = color;
    for (let dx = -tileW; dx <= tileW; dx += tileW) {
      octx.beginPath();
      octx.ellipse(dx + 260, 50, 310, 46, 0, 0, Math.PI * 2);
      octx.fill();
    }
    this._fogTileCache.set(color, canvas);
    return canvas;
  }

  _bakeTileImage(img, sx, sy, sw, sh, dstW, dstH) {
    const canvas = makeOffscreenCanvas(dstW, dstH);
    if (!canvas) return null;
    const octx = canvas.getContext('2d');
    if (!octx) return null;
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, dstW, dstH);
    return canvas;
  }

  _getRoofTileSet() {
    const tileW = 144;
    const tileH = 216;
    const cityId = this.activeCity?.id;
    const cityRoofMid = this._getCityProp('roof_mid');
    if (cityRoofMid && cityId) {
      const cached = this._roofTileCache.get(cityId);
      if (cached) return cached;
      const bake = (img) => {
        if (!img) return null;
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (iw === tileW && ih === tileH) return img;
        return this._bakeTileImage(img, 0, 0, iw, ih, tileW, tileH) || img;
      };
      const midBaked = bake(cityRoofMid);
      const variantKeys = ['roof_mid', 'roof_mid_window', 'roof_mid_window_lit', 'roof_mid_poster'];
      const variants = [];
      for (const k of variantKeys) {
        const img = this._getCityProp(k);
        if (img) variants.push(k === 'roof_mid' ? midBaked : bake(img));
      }
      const set = {
        capL: bake(this._getCityProp('roof_cap_left')) || midBaked,
        capR: bake(this._getCityProp('roof_cap_right')) || midBaked,
        wall: bake(this._getCityProp('wall_fill')) || midBaked,
        variants: variants.length > 0 ? variants : [midBaked]
      };
      this._roofTileCache.set(cityId, set);
      return set;
    }
    if (this.propsImg && this.propsAtlas?.frames?.roof_mid) {
      if (this._propsRoofTiles) return this._propsRoofTiles;
      const bakeAtlas = (key) => {
        const f = this.propsAtlas.frames[key];
        if (!f) return null;
        return this._bakeTileImage(this.propsImg, f.x, f.y, f.w, f.h, tileW, tileH);
      };
      const midBaked = bakeAtlas('roof_mid');
      if (!midBaked) return null;
      const variants = [midBaked];
      const winBaked = bakeAtlas('roof_mid_window');
      if (winBaked) variants.push(winBaked);
      const posterBaked = bakeAtlas('roof_mid_poster');
      if (posterBaked) variants.push(posterBaked);
      this._propsRoofTiles = {
        capL: bakeAtlas('roof_cap_left') || midBaked,
        capR: bakeAtlas('roof_cap_right') || midBaked,
        wall: bakeAtlas('wall_fill') || midBaked,
        variants
      };
      return this._propsRoofTiles;
    }
    return null;
  }

  isCityAssetsReady(cityId) {
    return Boolean(this.loadedCityIds && this.loadedCityIds.has(cityId));
  }

  _getCityProp(name, city = this.activeCity) {
    const url = city?.assets?.props?.[name];
    return url ? this.cityImgCache.get(url) || null : null;
  }

  loadDeferredAssets() {
    if (this._deferredPromise) return this._deferredPromise;
    this._deferredStarted = true;
    this.deferredSpritesReady = false;
    const priorityOrder = [
      'otter:fall',
      'otter:stumble',
      'otter:vault',
      'otter:bounce',
      'bug:tackle',
      'bug:idle',
      'otter:caught',
      'otter:slide',
      'otter:climb',
      'otter:hang',
      'otter:pullup',
      'otter:swing',
      'otter:fastdrop',
      'otter:celebrate',
      'otter:idle'
    ];
    const rank = (e) => {
      const idx = priorityOrder.indexOf(`${e.who}:${e.key}`);
      return idx === -1 ? 99 : idx;
    };
    const ordered = [...(this._deferredEntries || [])].sort((a, b) => rank(a) - rank(b));
    this._deferredPromise = (async () => {
      const pause = (ms = 60) => new Promise((r) => setTimeout(r, ms));
      if (this._openingWarmPromises.length > 0) {
        await Promise.all(this._openingWarmPromises);
      }
      for (const item of ordered) {
        const mapKey = `${item.who}:${item.key}`;
        if (this.spriteImgs.has(mapKey)) continue;
        await pause(60);
        const img = await this._loadDrawnSprite(`assets/sprites/${item.def.file}`);
        if (img) {
          await this._warmAndRegisterSprite(mapKey, img, item.who);
        }
      }
      try {
        await pause(400);
        const drawnEng = resolveDrawnArt('assets/engineer/engineer_atlas.webp');
        let loaded = false;
        let engImg = null;
        if (drawnEng?.atlas) {
          try {
            const dRes = await fetch(drawnEng.atlas);
            if (dRes.ok) {
              const atlas = await dRes.json();
              const imgPath = drawnEng.file || `assets/engineer/drawn/${atlas.image || 'engineer_atlas.webp'}`;
              const dImg = await this._loadSpriteBlob(imgPath);
              if (dImg) {
                this.engineerAtlas = atlas;
                engImg = dImg;
                loaded = true;
              }
            }
          } catch {}
        }
        if (!loaded) {
          const res = await fetch('assets/engineer/engineer_atlas.json');
          if (res.ok) {
            this.engineerAtlas = await res.json();
            engImg = await this._loadSpriteBlob(`assets/engineer/${this.engineerAtlas.image || 'engineer_atlas.webp'}`);
          }
        }
        if (engImg) {
          const warmed = await this._warmSpriteBitmap(engImg, this._getEngineerScale());
          if (warmed || !engImg._isSpriteHandle) this.engineerImg = engImg;
        }
      } catch {}
      if (this._gpuWarmQueue.length > 0 && typeof requestAnimationFrame === 'function') {
        await new Promise((resolve) => {
          let ticks = 0;
          const timer = setTimeout(resolve, 120);
          const step = () => {
            ticks += 1;
            if (this._gpuWarmQueue.length === 0 || ticks >= 4) {
              clearTimeout(timer);
              resolve();
            } else {
              requestAnimationFrame(step);
            }
          };
          requestAnimationFrame(step);
        });
      }
      this.deferredSpritesReady = true;
    })();
    return this._deferredPromise;
  }

  _drawProp(ctx, name, dx, dy, dw, dh) {
    const f = this.propsAtlas?.frames?.[name];
    if (!this.propsImg || !f) return false;
    ctx.drawImage(this.propsImg, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
    return true;
  }

  triggerEngineerCheer() {
    this.engineerAnim = 'cheer';
    this.engineerAnimTime = 0;
  }

  reset() {
    this.particles = [];
    this.popups = [];
    this.shake = 0;
    this.engineerAnim = 'idle';
    this.engineerAnimTime = 0;
  }

  addShake(amount) {
    this.shake = Math.max(this.shake, amount);
  }

  spawnDust(x, y, color = '#e2cbb5', count = 6) {
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x,
        y,
        vx: -40 - Math.random() * 90,
        vy: -25 - Math.random() * 85,
        r: 3 + Math.random() * 4,
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45,
        color
      });
    }
  }

  spawnSpark(x, y, color = '#2dd4bf', count = 10) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 170;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 50,
        r: 2.5 + Math.random() * 3.5,
        life: 0.32 + Math.random() * 0.25,
        maxLife: 0.55,
        color
      });
    }
  }

  spawnPopup(text, x, y, color = '#5eead4') {
    this.popups.push({ text, x, y, life: 0.85, maxLife: 0.85, color });
  }

  updateEffects(dt) {
    this.shake = Math.max(0, this.shake - dt * 28);
    this.engineerAnimTime += dt;
    if (this.engineerAnim === 'cheer' && this.engineerAtlas?.animations?.cheer) {
      const cheer = this.engineerAtlas.animations.cheer;
      const total = cheer.frames.length / (cheer.fps || 12);
      if (this.engineerAnimTime >= total) {
        this.engineerAnim = cheer.next || 'idle';
        this.engineerAnimTime = 0;
      }
    }
    let pWrite = 0;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.life -= dt;
      if (p.life > 0) {
        if (pWrite !== i) this.particles[pWrite] = p;
        pWrite += 1;
      }
    }
    this.particles.length = pWrite;

    let popWrite = 0;
    for (let i = 0; i < this.popups.length; i += 1) {
      const pop = this.popups[i];
      pop.y -= 48 * dt;
      pop.life -= dt;
      if (pop.life > 0) {
        if (popWrite !== i) this.popups[popWrite] = pop;
        popWrite += 1;
      }
    }
    this.popups.length = popWrite;
  }

  /**
   * Computes camera view following Builder Luke's exact camera spec:
   * - logical_height = 720
   * - min_view_width_px = 1000 (portrait phones zoom out uniformly so 1.5s lookahead survives!)
   * - player_screen_fraction_x = 0.32
   */
  computeCamera(viewW, viewH, otter, level) {
    const camSpec = level.camera || {};
    const logicalH = camSpec.logical_height || 720;
    const isPortrait = viewH > viewW;
    const minViewW = isPortrait ? 800 : (camSpec.min_view_width_px || 1000);
    const playerFrac = isPortrait ? 0.20 : (camSpec.player_screen_fraction_x || 0.32);

    let scale = viewH / logicalH;
    let worldW = viewW / scale;
    let worldH = logicalH;

    if (worldW < minViewW) {
      scale = viewW / minViewW;
      worldW = minViewW;
      worldH = viewH / scale;
    }

    const camX = Math.max(-220, otter.x - worldW * playerFrac);
    // On portrait phones, center the playfield vertically so sky and building wall stay balanced.
    const camY = isPortrait ? (logicalH - worldH) * 0.50 : Math.min(0, logicalH - worldH) * 0.45;
    return { scale, worldW, worldH, camX, camY, isPortrait };
  }

  render(ctx, viewW, viewH, level, otter, bug, simTime, debugMode = false) {
    const cam = this.computeCamera(viewW, viewH, otter, level);
    const { scale, worldW, worldH, isPortrait } = cam;
    // Snap camera to integer logical pixels so 1:1 desktop renders hit Skia's fast integer blit path
    const camX = Math.round(cam.camX);
    const camY = Math.round(cam.camY);
    const prevIsPortrait = this._lastIsPortrait;
    this._lastIsPortrait = isPortrait;
    this._lastCamX = camX;
    if (typeof prevIsPortrait === 'boolean' && prevIsPortrait !== isPortrait) {
      this._rewarmSpritesForOrientation(isPortrait);
    }

    const sx = this.shake > 0 ? Math.round((Math.random() - 0.5) * this.shake) : 0;
    const sy = this.shake > 0 ? Math.round((Math.random() - 0.5) * this.shake) : 0;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(sx, sy - camY);

    // Warm at most one pre-decoded sprite surface per frame before the opaque sky paints over it
    this._flushGpuWarmQueue(ctx, camY, 1);

    // 1. Sky & San Francisco Parallax Backdrop (fills full viewport edge-to-edge on portrait phones)
    this._drawSkyAndParallax(ctx, camX, camY, worldW, worldH, simTime, level);

    // 2. World space
    ctx.save();
    ctx.translate(-camX, 0);

    // Non-colliding roof decor behind platforms
    this._drawDecor(ctx, level.decor, camX, worldW, 'back');

    // Platforms & vault obstacles
    this._drawPlatforms(ctx, level.platforms, camX, worldW, camY, worldH);

    // Moving scaffolds
    this._drawMovingPlatforms(ctx, level.movingPlatforms, camX, worldW, simTime);

    // Blinking neon sign platforms (Tokyo)
    this._drawNeonSigns(ctx, level.neonSigns, camX, worldW, simTime);

    // Bounce pads (mint/cyan interactable rim)
    this._drawBouncePads(ctx, level.bouncePads, camX, worldW, simTime);

    // Timed bat swarm gates (Austin)
    this._drawBatSwarmGates(ctx, level.batSwarmGates, camX, worldW, simTime);

    // Airborne wind gust lanes (Washington D.C.)
    this._drawWindGustZones(ctx, level.windGustZones, camX, worldW, simTime);

    // Engine-drawn painted decals (takeoff chevron stripes & awning up arrows)
    this._drawDecals(ctx, level.decals, camX, worldW, simTime);

    // Grabbable ledges
    this._drawLedges(ctx, level.ledges, camX, worldW);

    // Crane swing hooks & cables
    this._drawSwingHooks(ctx, level.swingHooks, camX, worldW, otter);

    // Fast-drop grates
    this._drawFastDropZones(ctx, level.fastDropZones, camX, worldW);

    // Delivery Zone & waiting Cognition engineer
    this._drawDeliveryZone(ctx, level.deliveryZone, level.decor, simTime, camX, worldW);

    // Pickups (Commits +100, Fixups +250)
    this._drawPickups(ctx, level.pickups, camX, worldW, simTime);

    // Actors
    this._drawBug(ctx, bug, otter, simTime);
    this._drawOtter(ctx, otter, simTime);

    // Pre-edge hazard markers drawn in front of actors so BUS / LIFT / TRAIN / NEON / BATS are always readable
    this._drawAllPreEdgeMarkers(ctx, level, camX, worldW, otter);

    // Particles & floating score popups
    this._drawParticles(ctx);
    this._drawPopups(ctx);

    if (debugMode) {
      this._drawDebugOverlay(ctx, level, otter, bug);
    }

    ctx.restore();
    ctx.restore();
  }

  _drawSkyAndParallax(ctx, camX, camY, worldW, worldH, simTime, level) {
    const topY = Math.floor(camY - 2);
    const botY = Math.ceil(camY + worldH + 2);
    const viewW = Math.ceil(worldW);
    const skyStops = level?.bindings?.sky?.stops;
    const renderCity = level?.city || this.activeCity;
    const skyKey = renderCity?.id || 'default';
    let skyCache = this._skyGradCache;
    if (!skyCache || skyCache.ctx !== ctx || skyCache.key !== skyKey || skyCache.stopsRef !== skyStops) {
      const grad = ctx.createLinearGradient(0, 0, 0, 720);
      let bottomSkyColor = '#A8D8CE';
      let skySig = 'default';
      if (Array.isArray(skyStops) && skyStops.length >= 2) {
        const sigParts = [];
        for (const st of skyStops) {
          const t = Math.max(0, Math.min(1, (st.y ?? 0) / 720));
          grad.addColorStop(t, st.color);
          sigParts.push(`${st.y ?? 0}:${st.color}`);
        }
        bottomSkyColor = skyStops[skyStops.length - 1].color;
        skySig = sigParts.join('|');
      } else {
        grad.addColorStop(0, '#58B6A5');
        grad.addColorStop(0.55, '#8FD4C8');
        grad.addColorStop(1, '#A8D8CE');
      }
      skyCache = { ctx, key: skyKey, stopsRef: skyStops, skySig, grad, bottomSkyColor };
      this._skyGradCache = skyCache;
    }
    const { grad, bottomSkyColor, skySig } = skyCache;
    const bakedSkyKey = `${skyKey}:${skySig}`;
    const farUrl = renderCity?.assets?.skylineFar;
    const midUrl = renderCity?.assets?.skylineMid;
    const farImg = (farUrl && this.cityImgCache.get(farUrl)) || this.skylineFarImg;
    const midImg = (midUrl && this.cityImgCache.get(midUrl)) || this.skylineMidImg;

    // Distant skyline strip (opaque with sky gradient pre-composited for y=120..440)
    if (farImg) {
      ctx.fillStyle = grad;
      if (topY < 120) ctx.fillRect(0, topY, viewW, 120 - topY);
      const bakedFar = this._getBakedFarSkyline(farImg, skyStops, bakedSkyKey);
      const tileW = 4096;
      const tileH = 320;
      const srcW = bakedFar.width || tileW;
      const srcH = bakedFar.height || tileH;
      const scaleX = srcW / tileW;
      let startX = -Math.round(((camX + 400) * 0.18) % tileW);
      if (startX > 0) startX -= tileW;
      const y = 120;
      for (let x = startX; x < viewW; x += tileW) {
        const visX0 = x < 0 ? 0 : x;
        const visX1 = x + tileW > viewW ? viewW : x + tileW;
        const dw = visX1 - visX0;
        if (dw <= 0) continue;
        ctx.drawImage(bakedFar, (visX0 - x) * scaleX, 0, dw * scaleX, srcH, visX0, y, dw, tileH);
      }
      if (!midImg && botY > 440) {
        ctx.fillStyle = grad;
        ctx.fillRect(0, 440, viewW, botY - 440);
      }
    } else {
      ctx.fillStyle = grad;
      ctx.fillRect(0, topY, viewW, botY - topY);
    }

    // Mid-ground buildings parallax: top 140px alpha over far skyline, bottom 220px opaque with sky baked in
    if (midImg) {
      const bakedMid = this._getBakedMidSkyline(midImg, skyStops, bakedSkyKey);
      const tileW = 1024;
      let startX = -Math.round(((camX + 400) * 0.38) % tileW);
      if (startX > 0) startX -= tileW;
      if (bakedMid) {
        for (let x = startX; x < viewW; x += tileW) {
          const visX0 = x < 0 ? 0 : x;
          const visX1 = x + tileW > viewW ? viewW : x + tileW;
          const dw = visX1 - visX0;
          if (dw <= 0) continue;
          const sx = visX0 - x;
          ctx.drawImage(bakedMid.top, sx, 0, dw, bakedMid.splitY, visX0, 300, dw, bakedMid.splitY);
          ctx.drawImage(bakedMid.bot, sx, 0, dw, bakedMid.botH, visX0, 300 + bakedMid.splitY, dw, bakedMid.botH);
        }
      } else {
        for (let x = startX; x < viewW; x += tileW) {
          const visX0 = x < 0 ? 0 : x;
          const visX1 = x + tileW > viewW ? viewW : x + tileW;
          const dw = visX1 - visX0;
          if (dw <= 0) continue;
          ctx.drawImage(midImg, visX0 - x, 0, dw, 360, visX0, 300, dw, 360);
        }
      }
      if (botY > 660) {
        ctx.fillStyle = bottomSkyColor;
        ctx.fillRect(0, 660, viewW, botY - 660);
      }
    }

    // Painterly fog / atmospheric ribbons (city harbor haze strips when configured, else pre-baked seamless tile)
    const hasHarborHaze = Boolean(renderCity?.assets?.props?.harbor_haze_a || renderCity?.assets?.props?.harbor_haze_b);
    if (hasHarborHaze) {
      const hazeA = this._getCityProp('harbor_haze_a', renderCity);
      const hazeB = this._getCityProp('harbor_haze_b', renderCity);
      const drawHazeStrip = (img, bottomY, xOffset, driftSpeed) => {
        if (!img) return;
        const tileW = img.naturalWidth || img.width || 1024;
        const tileH = img.naturalHeight || img.height || 256;
        const y = Math.round(bottomY - tileH);
        let startX = -Math.round((((camX + 400 - xOffset) * 0.5 + simTime * driftSpeed) % tileW + tileW) % tileW);
        if (startX > 0) startX -= tileW;
        for (let x = startX; x < viewW; x += tileW) {
          const visX0 = x < 0 ? 0 : x;
          const visX1 = x + tileW > viewW ? viewW : x + tileW;
          const dw = visX1 - visX0;
          if (dw <= 0) continue;
          ctx.drawImage(img, visX0 - x, 0, dw, tileH, visX0, y, dw, tileH);
        }
      };
      // Match ny_rooftop_art_bindings_v1.json: parallax 0.5, haze_a bottom_left y=672, haze_b half-tile offset bottom_left y=640
      drawHazeStrip(hazeA, 672, 0, 8);
      drawHazeStrip(hazeB, 640, 512, 14);
    } else {
      const fogColor = renderCity?.id === 'london' ? 'rgba(225, 205, 225, 0.22)' : 'rgba(225, 248, 245, 0.24)';
      const fogTile = this._getBakedFogTile(fogColor);
      let fogStart = -Math.round((camX * 0.42 + simTime * 14) % 520);
      if (fogStart > 0) fogStart -= 520;
      if (fogTile) {
        for (let x = fogStart; x < viewW; x += 520) {
          const visX0 = x < 0 ? 0 : x;
          const visX1 = x + 520 > viewW ? viewW : x + 520;
          const dw = visX1 - visX0;
          if (dw <= 0) continue;
          ctx.drawImage(fogTile, visX0 - x, 0, dw, 100, visX0, 575, dw, 100);
        }
      } else {
        ctx.fillStyle = fogColor;
        for (let x = fogStart - 520; x < viewW + 520; x += 520) {
          if (x + 570 < 0 || x - 50 > viewW) continue;
          ctx.beginPath();
          ctx.ellipse(x + 260, 625, 310, 46, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  _drawDecor(ctx, decor, camX, worldW) {
    const viewRight = camX + worldW;
    for (let i = 0; i < decor.length; i += 1) {
      const d = decor[i];
      const dw = d.w || 80;
      if (d.x + dw < camX - 240 || d.x > viewRight + 240) continue;
      if (d.kind === 'engineer_npc' || d.kind === 'laptop_prop' || d.kind === 'ci_glow') continue;
      if (d.kind === 'tower_crane') continue;
      if (d.kind === 'banner') {
        const bannerImg = this._getCityProp('start_banner');
        if (bannerImg) {
          ctx.drawImage(bannerImg, d.x, d.y, d.w || bannerImg.width, d.h || bannerImg.height);
        }
        continue;
      }

      if (d.kind === 'transamerica_pyramid') {
        ctx.fillStyle = 'rgba(130, 148, 168, 0.45)';
        ctx.beginPath();
        ctx.moveTo(d.x + d.w * 0.5, d.y);
        ctx.lineTo(d.x + d.w, d.y + d.h);
        ctx.lineTo(d.x, d.y + d.h);
        ctx.closePath();
        ctx.fill();
      } else if (d.kind === 'sutro_tower') {
        ctx.strokeStyle = 'rgba(180, 108, 96, 0.48)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(d.x + d.w * 0.2, d.y + d.h);
        ctx.lineTo(d.x + d.w * 0.5, d.y);
        ctx.lineTo(d.x + d.w * 0.8, d.y + d.h);
        ctx.stroke();
      } else if (d.kind === 'water_tower') {
        if (!this._drawProp(ctx, 'water_tower', d.x, d.y, d.w, d.h)) {
          ctx.fillStyle = 'rgba(120, 92, 74, 0.55)';
          ctx.fillRect(d.x, d.y, d.w, d.h);
        }
      } else if (d.kind === 'shard_london') {
        ctx.fillStyle = 'rgba(124, 98, 160, 0.52)';
        ctx.beginPath();
        ctx.moveTo(d.x + d.w * 0.5, d.y);
        ctx.lineTo(d.x + d.w * 0.85, d.y + d.h);
        ctx.lineTo(d.x + d.w * 0.15, d.y + d.h);
        ctx.closePath();
        ctx.fill();
      } else if (d.kind === 'gherkin') {
        ctx.fillStyle = 'rgba(118, 94, 156, 0.5)';
        ctx.beginPath();
        ctx.ellipse(d.x + d.w * 0.5, d.y + d.h * 0.55, d.w * 0.36, d.h * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'st_pauls_dome') {
        ctx.fillStyle = 'rgba(116, 92, 152, 0.5)';
        ctx.beginPath();
        ctx.arc(d.x + d.w * 0.5, d.y + d.h * 0.55, Math.min(d.w, d.h) * 0.42, Math.PI, 0);
        ctx.lineTo(d.x + d.w * 0.92, d.y + d.h);
        ctx.lineTo(d.x + d.w * 0.08, d.y + d.h);
        ctx.closePath();
        ctx.fill();
      } else if (d.kind === 'london_eye') {
        const cx = d.x + d.w * 0.5;
        const cy = d.y + d.h * 0.48;
        const r = Math.min(d.w, d.h) * 0.44;
        ctx.strokeStyle = 'rgba(160, 138, 200, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const cityDecorImg = this._getCityProp(d.kind);
        if (cityDecorImg) {
          const drawW = d.w || cityDecorImg.width;
          const drawH = d.h || cityDecorImg.height;
          const isFog = d.kind === 'autumn_fog';
          if (drawW > worldW + 256) {
            const visX0 = Math.max(d.x, camX);
            const visX1 = Math.min(d.x + drawW, viewRight);
            const visW = Math.ceil(visX1 - visX0);
            if (visW > 0) {
              // Pre-bake a 1024px-wide seamless tile (with alpha baked in for autumn_fog)
              const tileW = 1024;
              const tileH = Math.round(drawH);
              const cacheKey = `${cityDecorImg.src || d.kind}:${tileW}x${tileH}:${isFog ? '07' : '1'}`;
              let bakedBand = this._wideDecorCache.get(cacheKey);
              if (!bakedBand) {
                const c = makeOffscreenCanvas(tileW, tileH);
                if (c) {
                  const octx = c.getContext('2d');
                  if (octx) {
                    const iw = cityDecorImg.naturalWidth || cityDecorImg.width;
                    const ih = cityDecorImg.naturalHeight || cityDecorImg.height;
                    if (isFog) octx.globalAlpha = 0.7;
                    octx.drawImage(cityDecorImg, 0, 0, iw, ih, 0, 0, tileW, tileH);
                    bakedBand = c;
                    this._wideDecorCache.set(cacheKey, bakedBand);
                  }
                }
              }
              if (bakedBand) {
                const startX = Math.floor((visX0 - d.x) / tileW) * tileW + d.x;
                for (let tx = startX; tx < visX1; tx += tileW) {
                  const dx = Math.round(tx < visX0 ? visX0 : tx);
                  const dxEnd = Math.round(tx + tileW > visX1 ? visX1 : tx + tileW);
                  const dwSeg = dxEnd - dx;
                  if (dwSeg <= 0) continue;
                  ctx.drawImage(bakedBand, dx - Math.round(tx), 0, dwSeg, tileH, dx, Math.round(d.y), dwSeg, tileH);
                }
              } else {
                if (isFog) ctx.globalAlpha = 0.7;
                const iw = cityDecorImg.naturalWidth || cityDecorImg.width;
                const ih = cityDecorImg.naturalHeight || cityDecorImg.height;
                const sx = ((visX0 - d.x) / drawW) * iw;
                const sw = (visW / drawW) * iw;
                ctx.drawImage(cityDecorImg, sx, 0, sw, ih, visX0, d.y, visW, drawH);
                if (isFog) ctx.globalAlpha = 1;
              }
            }
          } else {
            if (isFog) ctx.globalAlpha = 0.7;
            ctx.drawImage(cityDecorImg, d.x, d.y, drawW, drawH);
            if (isFog) ctx.globalAlpha = 1;
          }
        }
      }
    }
  }

  _drawPlatforms(ctx, platforms, camX, worldW, camY = 0, worldH = 720) {
    const viewRight = camX + worldW;
    const viewBot = camY + worldH + 20;
    const roofTiles = this._getRoofTileSet();
    const tileW = 144;
    const tileH = 216;
    for (let i = 0; i < platforms.length; i += 1) {
      const p = platforms[i];
      if (p.x + p.w < camX - 100 || p.x > viewRight + 100) continue;

      if (p.type === 'roof') {
        const roofDrawH = p.h + 520;
        const roofRight = p.x + p.w;
        const visLeft = p.x > camX ? p.x : camX;
        const visRight = roofRight < viewRight ? roofRight : viewRight;
        const visRoofBot = Math.min(p.y + roofDrawH, viewBot);
        if (visRight > visLeft && p.y < visRoofBot) {
          if (roofTiles) {
            const { capL, capR, wall, variants } = roofTiles;
            const vLen = variants.length;
            const firstIdx = Math.max(0, Math.floor((visLeft - p.x) / tileW));
            const row1Y = p.y + tileH - 12;
            const row2Y = p.y + tileH * 2 - 24;
            const drawRow1 = row1Y < visRoofBot;
            const drawRow2 = row2Y < visRoofBot;
            const row0H = Math.min(tileH, visRoofBot - p.y);
            const row1H = drawRow1 ? Math.min(tileH, visRoofBot - row1Y) : 0;
            const row2H = drawRow2 ? Math.min(tileH, visRoofBot - row2Y) : 0;
            for (let tileIdx = firstIdx; ; tileIdx += 1) {
              const tx = p.x + tileIdx * tileW;
              if (tx >= visRight) break;
              const dx = tx < visLeft ? visLeft : tx;
              const dxEnd = tx + tileW > visRight ? visRight : tx + tileW;
              const dw = dxEnd - dx;
              if (dw <= 0) continue;
              const sx = dx - tx;
              const img =
                tileIdx === 0
                  ? capL
                  : tx + tileW >= roofRight
                    ? capR
                    : variants[(i + tileIdx) % vLen];
              ctx.drawImage(img, sx, 0, dw, row0H, dx, p.y, dw, row0H);
              if (drawRow1) {
                ctx.drawImage(wall, sx, 0, dw, row1H, dx, row1Y, dw, row1H);
              }
              if (drawRow2) {
                ctx.drawImage(wall, sx, 0, dw, row2H, dx, row2Y, dw, row2H);
              }
            }
          } else {
            const visW = visRight - visLeft;
            const visH = visRoofBot - p.y;
            ctx.fillStyle = SF_PALETTE.roofBody;
            ctx.fillRect(visLeft, p.y, visW, visH);
            ctx.fillStyle = SF_PALETTE.roofTop;
            ctx.fillRect(visLeft, p.y, visW, Math.min(18, visH));
            ctx.fillStyle = SF_PALETTE.roofTrim;
            ctx.fillRect(visLeft, p.y, visW, Math.min(4, visH));
          }
          ctx.strokeStyle = SF_PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(visLeft, p.y);
          ctx.lineTo(visRight, p.y);
          if (p.x >= camX - 4) {
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x, visRoofBot);
          }
          if (roofRight <= viewRight + 4) {
            ctx.moveTo(roofRight, p.y);
            ctx.lineTo(roofRight, visRoofBot);
          }
          ctx.stroke();
        }
      } else if (p.type === 'marble_column') {
        if (p.tripped) ctx.globalAlpha = 0.45;
        const colImg = this._getCityProp(p.h >= 120 ? 'marble_column_tall' : 'marble_column') || this._getCityProp('marble_column');
        if (colImg) {
          ctx.drawImage(colImg, p.x - 4, p.y - 4, p.w + 8, p.h + 8);
        } else {
          ctx.fillStyle = '#e7e5e4';
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.strokeStyle = SF_PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        }
        if (p.tripped) ctx.globalAlpha = 1;
      } else if (p.type === 'planter_box' || p.type === 'mrt_signal' || p.type === 'solar_array') {
        if (p.tripped) ctx.globalAlpha = 0.45;
        const propImg = this._getCityProp(p.type);
        if (propImg) {
          ctx.drawImage(propImg, p.x - 4, p.y - 4, p.w + 8, p.h + 8);
        } else {
          ctx.fillStyle = '#0f766e';
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.strokeStyle = SF_PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        }
        if (p.tripped) ctx.globalAlpha = 1;
      } else if (p.type === 'chimney_stack') {
        if (p.tripped) ctx.globalAlpha = 0.45;
        const chimneyImg = this._getCityProp('chimney_stack');
        if (chimneyImg) {
          const extraTop = Math.round(p.h * 0.24);
          ctx.drawImage(chimneyImg, p.x - 4, p.y - extraTop, p.w + 8, p.h + extraTop + 4);
        } else {
          ctx.fillStyle = '#9a4332';
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.fillStyle = '#d6b28a';
          ctx.fillRect(p.x + 6, p.y - 12, 10, 12);
          ctx.fillRect(p.x + p.w - 16, p.y - 12, 10, 12);
          ctx.strokeStyle = SF_PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        }
        if (p.tripped) ctx.globalAlpha = 1;
      } else {
        if (p.tripped) ctx.globalAlpha = 0.45;
        const spriteKey =
          p.type === 'water_tower'
            ? 'water_tower'
            : p.type === 'ac_unit'
              ? 'ac_unit'
              : p.type === 'crate'
                ? p.h > 80
                  ? 'crate_large'
                  : 'crate_small'
                : 'duct_low';
        if (!this._drawProp(ctx, spriteKey, p.x - 4, p.y - 4, p.w + 8, p.h + 6)) {
          ctx.fillStyle = p.type === 'water_tower' ? '#8c6244' : p.type === 'ac_unit' ? '#64748b' : '#b45309';
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.strokeStyle = SF_PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        }
        if (p.tripped) ctx.globalAlpha = 1;
      }
    }
  }

  _drawMovingPlatforms(ctx, movingPlatforms, camX, worldW, simTime = 0) {
    for (const m of movingPlatforms) {
      if (m.x + m.w < camX - 120 || m.x > camX + worldW + 120) continue;

      if (m.style === 'bullet_train') {
        const trainImg = this._getCityProp('bullet_train_roof');
        const speedImg = this._getCityProp('bullet_train_speed_lines');
        if (speedImg) {
          ctx.globalAlpha = 0.65 + 0.25 * Math.sin(simTime * 18);
          ctx.drawImage(speedImg, m.x - 140, m.y - 18, m.w + 160, 76);
          ctx.globalAlpha = 1;
        }
        if (trainImg) {
          ctx.drawImage(trainImg, m.x - 8, m.y - 8, m.w + 16, 74);
          continue;
        }
      }

      if (m.type === 'mrt_train_roof' || m.type === 'mrt_express_roof') {
        const mrtImg = this._getCityProp('mrt_train_roof');
        if (mrtImg) {
          const drawH = Math.max(m.h + 54, 72);
          ctx.drawImage(mrtImg, m.x - 4, m.y - 6, m.w + 8, drawH);
          continue;
        }
      }

      if (m.type === 'moving_fire_escape') {
        const feImg = this._getCityProp('moving_fire_escape');
        const railImg = this._getCityProp('moving_fire_escape_railing');
        if (railImg) {
          const railW = m.w + 12;
          const railH = Math.round(
            railW * ((railImg.naturalHeight || railImg.height || 120) / (railImg.naturalWidth || railImg.width || 216))
          );
          ctx.drawImage(railImg, m.x - 6, m.y + m.h - 4, railW, railH);
        }
        if (feImg) {
          ctx.drawImage(feImg, m.x - 6, m.y - 4, m.w + 12, m.h + 24);
          continue;
        }
      }

      if (m.type === 'moving_bus_roof') {
        const busImg = this._getCityProp('double_decker_bus_roof');
        if (busImg) {
          const drawW = m.w;
          const drawH = Math.round(m.w * (228 / 400));
          const drawY = m.y - Math.round(drawH * (33 / 228));
          ctx.drawImage(busImg, m.x, drawY, drawW, drawH);
        } else {
          ctx.fillStyle = '#b91c1c';
          ctx.fillRect(m.x, m.y, m.w, 120);
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(m.x + 8, m.y + 18, m.w - 16, 36);
          ctx.strokeStyle = SF_PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.strokeRect(m.x, m.y, m.w, 120);
        }
        ctx.fillStyle = SF_PALETTE.interactableGlow;
        ctx.fillRect(m.x + 6, m.y, m.w - 12, 4);
        continue;
      }

      // Suspension cables
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x + 12, m.y);
      ctx.lineTo(m.x + 12, 0);
      ctx.moveTo(m.x + m.w - 12, m.y);
      ctx.lineTo(m.x + m.w - 12, 0);
      ctx.stroke();

      ctx.fillStyle = '#0f766e';
      ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.fillStyle = SF_PALETTE.interactableGlow;
      ctx.fillRect(m.x, m.y, m.w, 5);
      ctx.strokeStyle = SF_PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(m.x, m.y, m.w, m.h);
    }
  }

  _drawNeonSigns(ctx, neonSigns, camX, worldW, simTime) {
    if (!neonSigns || !neonSigns.length) return;
    for (const s of neonSigns) {
      if (s.x + s.w < camX - 120 || s.x > camX + worldW + 120) continue;
      ctx.save();
      const isCyan = (s.color || '').toLowerCase().includes('31e6') || (s.color || '').toLowerCase().includes('00');
      const platImg = this._getCityProp(s.isOn ? 'neon_sign_platform' : 'neon_sign_platform_off');
      const frameImg = this._getCityProp(
        isCyan
          ? s.isOn
            ? 'neon_sign_frame_cyan_on'
            : 'neon_sign_frame_cyan_off'
          : s.isOn
            ? 'neon_sign_frame_magenta_on'
            : 'neon_sign_frame_magenta_off'
      );
      ctx.globalAlpha = s.isOn ? 1 : 0.72;
      if (frameImg) {
        ctx.drawImage(frameImg, s.x - 6, s.y - 54, s.w + 12, 52);
      }
      if (platImg) {
        ctx.drawImage(platImg, s.x - 4, s.y - 4, s.w + 8, Math.max(22, s.h + 12));
      } else {
        ctx.fillStyle = s.isOn ? s.color || '#31e6ff' : '#334155';
        ctx.fillRect(s.x, s.y, s.w, Math.max(12, s.h));
        ctx.strokeStyle = SF_PALETTE.ink;
        ctx.lineWidth = 2;
        ctx.strokeRect(s.x, s.y, s.w, Math.max(12, s.h));
      }
      if (!s.isOn) {
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(s.x, s.y, s.w, Math.max(14, s.h));
        ctx.restore();
      }
      if (s.isOn) {
        const pulse = 0.65 + 0.35 * Math.sin(simTime * 10);
        ctx.strokeStyle = `rgba(255, 255, 255, ${pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x + 4, s.y);
        ctx.lineTo(s.x + s.w - 4, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  _drawAllPreEdgeMarkers(ctx, level, camX, worldW, otter = null) {
    for (const m of level.movingPlatforms || []) {
      const fromX = m.motion?.from_x ?? m.x;
      const toX = m.motion?.to_x ?? m.x + 400;
      const markerX = (m.takeoffX ?? fromX - 40) - 110;
      if (markerX < camX - 160 || markerX > camX + worldW + 160) continue;
      const span = Math.max(1, Math.abs(toX - fromX));
      const progress = Math.max(0, Math.min(1, Math.abs(m.x - fromX) / span));
      const markerY = Math.max(118, m.y - 132);
      const idStr = `${m.type || ''} ${m.id || ''}`.toLowerCase();
      const noun = idStr.includes('bus')
        ? 'BUS'
        : idStr.includes('train') || idStr.includes('mrt')
          ? 'TRAIN'
          : 'LIFT';
      const isBoarding = Boolean(
        otter &&
          (otter.ridingPlatform === m ||
            (otter.x + otter.w >= (m.takeoffX ?? fromX) - 24 &&
              otter.x <= m.x + m.w &&
              progress < 0.55))
      );
      let stateText;
      let accent;
      if (progress >= 0.55) {
        stateText = `${noun} AWAY`;
        accent = '#fbbf24';
      } else if (isBoarding || progress >= 0.01) {
        stateText = `${noun} BOARD`;
        accent = '#2dd4bf';
      } else {
        stateText = `${noun} READY`;
        accent = '#22c55e';
      }
      this._drawPreEdgeMarker(ctx, markerX, markerY, stateText, accent, progress);
    }
    for (const s of level.neonSigns || []) {
      const markerX = s.x - 110;
      if (markerX < camX - 160 || markerX > camX + worldW + 160) continue;
      this._drawPreEdgeMarker(
        ctx,
        markerX,
        Math.max(118, s.y - 124),
        s.isOn ? 'NEON ON' : 'NEON OFF',
        s.isOn ? '#31e6ff' : '#fbbf24',
        null
      );
    }
    for (const g of level.batGates || []) {
      const markerX = g.x - 150;
      if (markerX < camX - 180 || markerX > camX + worldW + 180) continue;
      this._drawPreEdgeMarker(
        ctx,
        markerX,
        Math.max(118, g.y - 44),
        g.isOpen ? 'BATS OPEN' : 'BATS • TAP',
        g.isOpen ? '#22c55e' : '#fbbf24',
        null
      );
    }
  }

  _drawPreEdgeMarker(ctx, x, y, label, accent, progress = null) {
    ctx.save();
    const w = 138;
    const h = progress !== null ? 36 : 26;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(x - w * 0.5, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x - w * 0.5 + 13, y + 13, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '800 12.5px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, x - w * 0.5 + 23, y + 13);

    if (progress !== null) {
      const barX = x - w * 0.5 + 9;
      const barY = y + 25;
      const barW = w - 18;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(barX, barY, barW, 5);
      ctx.fillStyle = accent;
      ctx.fillRect(barX, barY, Math.max(6, barW * (1 - progress)), 5);
    }
    ctx.restore();
  }

  _drawBouncePads(ctx, pads, camX, worldW, simTime) {
    for (const b of pads) {
      if (b.x + b.w < camX - 100 || b.x > camX + worldW + 100) continue;
      const elapsed = simTime - (b.lastTriggeredAt ?? -10);
      const squashing = elapsed >= 0 && elapsed < 0.24;
      const isSteam = b.style === 'steam_vent' || b.style === 'mega_steam_vent';
      if (isSteam) {
        const bursting = elapsed >= 0 && elapsed < 0.42;
        const propKey =
          b.style === 'mega_steam_vent'
            ? bursting
              ? 'mega_steam_vent_burst'
              : 'mega_steam_vent'
            : bursting
              ? 'steam_vent_burst'
              : 'steam_vent';
        const ventImg = this._getCityProp(propKey);
        if (ventImg) {
          const drawW = Math.max(b.w + 24, 72);
          const drawH = bursting ? (b.style === 'mega_steam_vent' ? 190 : 155) : 95;
          ctx.drawImage(ventImg, b.x + b.w * 0.5 - drawW * 0.5, b.y + b.h - drawH + 8, drawW, drawH);
          continue;
        }
      }
      const isFoodTruck = b.style === 'food_truck' || b.style === 'mega_food_truck';
      if (isFoodTruck) {
        const propKey =
          b.style === 'mega_food_truck'
            ? squashing
              ? 'mega_food_truck_squash'
              : 'mega_food_truck_bounce'
            : squashing
              ? 'food_truck_squash'
              : 'food_truck_bounce';
        const truckImg = this._getCityProp(propKey);
        if (truckImg) {
          const drawW = Math.max(b.w + 76, 130);
          const drawH = Math.round(drawW * 0.56);
          ctx.drawImage(truckImg, b.x + b.w * 0.5 - drawW * 0.5, b.y - 6, drawW, drawH);
          continue;
        }
      }
      const isMarbleStep = b.style === 'marble_step' || b.style === 'mega_marble_step';
      if (isMarbleStep) {
        const propKey =
          b.style === 'mega_marble_step'
            ? squashing
              ? 'marble_step_mega_bounce_squash'
              : 'marble_step_mega_bounce'
            : squashing
              ? 'marble_step_bounce_squash'
              : 'marble_step_bounce';
        const stepImg = this._getCityProp(propKey);
        if (stepImg) {
          const drawW = Math.max(b.w + 56, 110);
          const drawH = 54;
          ctx.drawImage(stepImg, b.x + b.w * 0.5 - drawW * 0.5, b.y - 10, drawW, drawH);
          continue;
        }
      }
      const key = squashing ? 'awning_bounce_squash' : 'awning_bounce';
      const squashOffsetY = squashing ? Math.sin((elapsed / 0.24) * Math.PI) * 7 : 0;
      const drawH = b.h + 36 - squashOffsetY;
      if (!this._drawProp(ctx, key, b.x - 10, b.y - 6 + squashOffsetY, b.w + 20, drawH)) {
        const pulse = 0.65 + 0.35 * Math.sin(simTime * 8);
        const isMega = b.power_px_s <= -1340;
        ctx.fillStyle = isMega ? '#06b6d4' : '#14b8a6';
        ctx.beginPath();
        ctx.roundRect(b.x - 4, b.y - 4 + squashOffsetY, b.w + 8, b.h + 6 - squashOffsetY * 0.4, 6);
        ctx.fill();
        ctx.strokeStyle = SF_PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = `rgba(94, 234, 212, ${pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(b.x - 2, b.y - 5 + squashOffsetY);
        ctx.lineTo(b.x + b.w + 2, b.y - 5 + squashOffsetY);
        ctx.stroke();
      }
    }
  }

  _drawBatSwarmGates(ctx, gates, camX, worldW, simTime) {
    if (!gates || !gates.length) return;
    const altFrame = Math.floor(simTime * 8) % 2 === 1;
    for (const g of gates) {
      if (g.x + g.w < camX - 140 || g.x > camX + worldW + 140) continue;
      ctx.save();
      const spriteKey = g.isOpen
        ? altFrame
          ? 'bat_swarm_gate_open_b'
          : 'bat_swarm_gate_open'
        : altFrame
          ? 'bat_swarm_gate_closed_b'
          : 'bat_swarm_gate';
      const gateImg = this._getCityProp(spriteKey);
      // High-contrast open vs closed frame against Austin's purple dusk skyline (Yoda Rule 7)
      ctx.fillStyle = g.isOpen ? 'rgba(45, 212, 191, 0.18)' : 'rgba(239, 68, 68, 0.3)';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = g.isOpen ? '#5eead4' : '#fbbf24';
      ctx.lineWidth = 3;
      ctx.strokeRect(g.x, g.y, g.w, g.h);

      if (gateImg) {
        ctx.drawImage(gateImg, g.x - 10, g.y - 8, g.w + 20, g.h + 16);
      }
      const telImg = this._getCityProp(g.isOpen ? 'bat_swarm_telegraph_open' : 'bat_swarm_telegraph');
      if (telImg) {
        ctx.drawImage(telImg, g.x - 8, g.y - 34, g.w + 16, 22);
      }
      ctx.restore();
    }
  }

  _drawWindGustZones(ctx, zones, camX, worldW, simTime) {
    if (!zones || !zones.length) return;
    const streakImg = this._getCityProp('wind_gust_streak');
    for (const z of zones) {
      if (z.x + z.w < camX - 160 || z.x > camX + worldW + 160) continue;
      ctx.save();
      ctx.fillStyle = 'rgba(254, 243, 199, 0.14)';
      ctx.fillRect(z.x, z.y, z.w, z.h);
      const shift = (simTime * 220) % 240;
      if (streakImg) {
        ctx.globalAlpha = 0.78;
        const visStart = Math.max(z.x - 240, camX - 240);
        const visEnd = Math.min(z.x + z.w, camX + worldW + 240);
        const firstStep = Math.floor((visStart - (z.x - 240 + shift)) / 240);
        for (let sx = z.x - 240 + shift + Math.max(0, firstStep) * 240; sx < visEnd; sx += 240) {
          ctx.drawImage(streakImg, Math.max(z.x, sx), z.y + 30, 220, 90);
          ctx.drawImage(streakImg, Math.max(z.x, sx + 90), z.y + 145, 220, 90);
        }
      } else {
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.7)';
        ctx.lineWidth = 3;
        for (let row = 0; row < 4; row++) {
          const ly = z.y + 40 + row * 65;
          const lx = z.x + ((simTime * 240 + row * 95) % Math.max(120, z.w - 110));
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 90, ly);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  _drawDecals(ctx, decals, camX, worldW, simTime) {
    if (!decals) return;
    // 21 takeoff edge amber chevron stripes (>>>)
    for (const c of decals.chevron_stripes || []) {
      if (c.x + c.w < camX - 100 || c.x > camX + worldW + 100) continue;
      const count = 3;
      const step = c.w / count;
      const midY = c.y + c.h * 0.5;
      const halfH = c.h * 0.42;
      const thick = Math.max(6, step * 0.42);
      ctx.save();
      ctx.fillStyle = c.color || '#FFC24B';
      ctx.strokeStyle = c.outline || '#3A2E12';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      for (let i = 0; i < count; i += 1) {
        const x0 = c.x + i * step;
        const tipX = x0 + step * 0.92;
        ctx.beginPath();
        ctx.moveTo(x0, midY - halfH);
        ctx.lineTo(x0 + thick, midY - halfH);
        ctx.lineTo(tipX, midY);
        ctx.lineTo(x0 + thick, midY + halfH);
        ctx.lineTo(x0, midY + halfH);
        ctx.lineTo(tipX - thick, midY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5 floating amber up arrows above awning bounce pads
    const bob = Math.sin(simTime * 5.2) * 4;
    for (const a of decals.up_arrows || []) {
      if (a.x + a.w < camX - 100 || a.x > camX + worldW + 100) continue;
      const cx = a.x + a.w * 0.5;
      const topY = a.y + bob;
      const botY = topY + a.h;
      const headY = topY + a.h * 0.46;
      const shaftHalfW = a.w * 0.2;
      const headHalfW = a.w * 0.48;
      ctx.save();
      ctx.fillStyle = a.color || '#FFC24B';
      ctx.strokeStyle = a.outline || '#3A2E12';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(cx + headHalfW, headY);
      ctx.lineTo(cx + shaftHalfW, headY);
      ctx.lineTo(cx + shaftHalfW, botY);
      ctx.lineTo(cx - shaftHalfW, botY);
      ctx.lineTo(cx - shaftHalfW, headY);
      ctx.lineTo(cx - headHalfW, headY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawLedges(ctx, ledges, camX, worldW) {
    const cityLedgeImg = this._getCityProp('fire_escape_tread');
    for (const l of ledges) {
      if (l.x + l.w < camX - 100 || l.x > camX + worldW + 100) continue;
      if (cityLedgeImg) {
        const drawW = l.w + 8;
        const drawH = 40;
        const tiles = drawW > 220 ? Math.max(2, Math.round(drawW / 140)) : 1;
        const segW = drawW / tiles;
        for (let t = 0; t < tiles; t += 1) {
          ctx.drawImage(cityLedgeImg, l.x - 4 + t * segW, l.y - 4, segW, drawH);
        }
        continue;
      }
      if (this._drawProp(ctx, 'ledge_hang', l.x - 4, l.y - 4, l.w + 8, 28)) {
        continue;
      }
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(l.x, l.y, l.w, 14);
      ctx.fillStyle = '#5eead4';
      ctx.fillRect(l.x, l.y, l.w, 4);
      ctx.strokeStyle = SF_PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(l.x, l.y, l.w, 14);
    }
  }

  _drawSwingHooks(ctx, hooks, camX, worldW, otter) {
    for (const s of hooks) {
      if (s.anchor.x < camX - 240 || s.anchor.x > camX + worldW + 240) continue;

      const isActive = otter.state === 'swing' && otter.activeSwing === s;
      const endX = isActive ? otter.x + otter.w * 0.5 : s.attach_point.x;
      const endY = isActive ? otter.y + otter.h * 0.5 : s.attach_point.y;

      // Crane cable
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.anchor.x, 0);
      ctx.lineTo(s.anchor.x, s.anchor.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Grab ring with mint glow
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = SF_PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(endX, endY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Faint grab radius indicator
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.26)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(s.attach_point.x, s.attach_point.y, s.trigger_radius_px || 85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  _drawFastDropZones(ctx, zones, camX, worldW) {
    for (const z of zones) {
      if (z.x + z.w < camX - 150 || z.x > camX + worldW + 150) continue;
      const cx = z.x + z.w * 0.5;
      const plateW = Math.max(z.w, 64);
      const plateX = cx - plateW * 0.5;
      const plateH = 14;
      const plateY = z.y + z.h - plateH;

      ctx.save();

      // Painted crane-yard diagonal hazard-stripe curb plate on the roof edge
      ctx.save();
      ctx.beginPath();
      ctx.rect(plateX, plateY, plateW, plateH);
      ctx.clip();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(plateX, plateY, plateW, plateH);
      ctx.fillStyle = '#1e1b2e';
      const stripeW = 11;
      for (let sx = plateX - plateH; sx < plateX + plateW + plateH; sx += stripeW * 2) {
        ctx.beginPath();
        ctx.moveTo(sx, plateY + plateH);
        ctx.lineTo(sx + plateH, plateY);
        ctx.lineTo(sx + plateH + stripeW, plateY);
        ctx.lineTo(sx + stripeW, plateY + plateH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = SF_PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(plateX, plateY, plateW, plateH);

      // Large comic-inked down arrow centered cleanly above the hazard plate (no small text)
      const arrowW = 46;
      const arrowH = 52;
      const shaftW = 18;
      const headH = 26;
      const botY = plateY - 6;
      const midY = botY - headH;
      const topY = botY - arrowH;

      ctx.beginPath();
      ctx.moveTo(cx - shaftW * 0.5, topY);
      ctx.lineTo(cx + shaftW * 0.5, topY);
      ctx.lineTo(cx + shaftW * 0.5, midY);
      ctx.lineTo(cx + arrowW * 0.5, midY);
      ctx.lineTo(cx, botY);
      ctx.lineTo(cx - arrowW * 0.5, midY);
      ctx.lineTo(cx - shaftW * 0.5, midY);
      ctx.closePath();
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = SF_PALETTE.ink;
      ctx.stroke();

      // Inner highlight chevron on the arrow head for crisp readability at 844x390
      ctx.beginPath();
      ctx.moveTo(cx - 11, midY + 5);
      ctx.lineTo(cx, botY - 8);
      ctx.lineTo(cx + 11, midY + 5);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawDeliveryZone(ctx, dz, decor, simTime, camX = -Infinity, worldW = Infinity) {
    if (!dz) return;
    if (dz.x + Math.max(dz.w, 360) < camX - 100 || dz.x - 100 > camX + worldW + 100) return;
    const pulse = 0.55 + 0.45 * Math.sin(simTime * 6);

    // Green CI check glow
    ctx.fillStyle = `rgba(45, 212, 191, ${0.14 + pulse * 0.14})`;
    ctx.fillRect(dz.x, dz.y - 40, dz.w, dz.h + 40);

    // Archway banner
    const recipient = (this.activeCity?.recipient || 'Priya').toUpperCase();
    const bannerText = `PR DELIVERY • ${recipient}`;
    ctx.font = 'bold 14px monospace';
    let bannerW = this._deliveryBannerWidthCache.get(bannerText);
    if (bannerW === undefined) {
      bannerW = Math.max(220, Math.ceil(ctx.measureText(bannerText).width) + 32);
      this._deliveryBannerWidthCache.set(bannerText, bannerW);
    }
    ctx.fillStyle = '#0d9488';
    ctx.strokeStyle = SF_PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.fillRect(dz.x + 12, dz.y - 68, bannerW, 34);
    ctx.strokeRect(dz.x + 12, dz.y - 68, bannerW, 34);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(bannerText, dz.x + 28, dz.y - 46);

    // Waiting Cognition engineer (Artist Dooku's animated sprite atlas, with fallback)
    const engX = dz.x + 215;
    const feetY = dz.y + dz.h;
    ctx.fillStyle = '#334155';
    ctx.fillRect(engX - 72, feetY - 34, 52, 34);
    ctx.strokeRect(engX - 72, feetY - 34, 52, 34);

    // Laptop on desk
    ctx.fillStyle = '#2dd4bf';
    ctx.fillRect(engX - 64, feetY - 48, 28, 14);
    ctx.strokeRect(engX - 64, feetY - 48, 28, 14);

    if (this.engineerImg && this.engineerAtlas?.animations) {
      const anim = this.engineerAtlas.animations[this.engineerAnim] || this.engineerAtlas.animations.idle;
      const fps = anim.fps || 8;
      const frameIdx = anim.loop
        ? Math.floor(this.engineerAnimTime * fps) % anim.frames.length
        : Math.min(anim.frames.length - 1, Math.floor(this.engineerAnimTime * fps));
      const f = anim.frames[frameIdx];
      const drawScale = this._getEngineerScale(); // 288x432 -> 72x108 px on rooftop (adapts to resized sheets)
      const anchorX = (this.engineerAtlas.anchor?.x || 144) * drawScale;
      const anchorY = (this.engineerAtlas.anchor?.y || 412) * drawScale;
      const dw = f.w * drawScale;
      const dh = f.h * drawScale;
      const scaledSheet = this._getScaledSprite(this.engineerImg, drawScale);
      if (scaledSheet) {
        const sScale = this._scaledSpriteCache.get(this.engineerImg)?.scale ?? (Math.abs(drawScale - 1) >= 0.01 ? drawScale : 1);
        ctx.drawImage(
          scaledSheet,
          Math.round(f.x * sScale),
          Math.round(f.y * sScale),
          Math.round(f.w * sScale),
          Math.round(f.h * sScale),
          engX - anchorX,
          feetY - anchorY,
          dw,
          dh
        );
      } else if (!this.engineerImg._isSpriteHandle) {
        ctx.drawImage(
          this.engineerImg,
          f.x,
          f.y,
          f.w,
          f.h,
          engX - anchorX,
          feetY - anchorY,
          dw,
          dh
        );
      }
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(engX - 13, feetY - 56, 26, 36, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#d99a6c';
      ctx.beginPath();
      ctx.arc(engX, feetY - 68, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  _drawPickups(ctx, pickups, camX, worldW, simTime) {
    for (const c of pickups) {
      if (c.collected) continue;
      if (c.x < camX - 60 || c.x > camX + worldW + 60) continue;

      const bob = Math.sin(simTime * 6 + c.x * 0.02) * 5;
      const isRisky = c.type === 'risky';
      const drawSize = isRisky ? 40 : 32;
      if (!this._drawProp(ctx, 'commit_pickup', c.x - drawSize * 0.5, c.y + bob - drawSize * 0.5, drawSize, drawSize)) {
        const size = isRisky ? 14 : 11;
        ctx.save();
        ctx.translate(c.x, c.y + bob);
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle = isRisky ? '#fbbf24' : '#2dd4bf';
        ctx.strokeStyle = SF_PALETTE.ink;
        ctx.lineWidth = 2.5;
        ctx.fillRect(-size * 0.7, -size * 0.7, size * 1.4, size * 1.4);
        ctx.strokeRect(-size * 0.7, -size * 0.7, size * 1.4, size * 1.4);
        ctx.restore();
      }
    }
  }

  _drawOtter(ctx, otter, simTime) {
    const cx = otter.x + otter.w * 0.5;
    const feetY = otter.y + otter.h;

    // Map gameplay state -> Artist Dooku's 15 otter animations
    let animName = OTTER_STATE_ANIM[otter.state] || 'run';
    let img = this.spriteImgs.get(`otter:${animName}`);
    let holdUprightJump = false;
    if (!img) {
      holdUprightJump = animName === 'fall' && !otter.grounded;
      animName = otter.grounded ? 'run' : 'jump';
      img = this.spriteImgs.get(`otter:${animName}`);
    }
    const animDef = this.spritesAtlas?.otter?.animations?.[animName];
    if (img && animDef) {
      const [cw, ch] = this.spritesAtlas.otter.cell || [256, 256];
      const [ax, ay] = this.spritesAtlas.otter.anchor || [128, 236];
      const fps = animDef.fps || 12;
      const rawIdx = Math.floor(simTime * fps);
      const frameIdx = holdUprightJump
        ? 0
        : (animDef.loop ? rawIdx % animDef.frames : Math.min(animDef.frames - 1, rawIdx % animDef.frames));
      // >= 100px tall at 1280x720 (174*0.62 = 108px) and >= 70px tall at 390x844 (174*0.88*0.4875 = 75px)
      const scale = this._getOtterScale();
      const sheetScale = this._getSheetScale(img);
      const srcCw = cw * sheetScale;
      const srcCh = ch * sheetScale;
      const imgScale = scale / sheetScale;
      const dw = Math.round(cw * scale);
      const dh = Math.round(ch * scale);
      const scaledSheet = this._getScaledSprite(img, imgScale);
      const sScale = scaledSheet
        ? (this._scaledSpriteCache.get(img)?.scale ?? (Math.abs(imgScale - 1) >= 0.01 ? imgScale : 1))
        : 1;
      if (Math.abs(otter.squashX - 1) < 0.002 && Math.abs(otter.squashY - 1) < 0.002) {
        const dx = Math.round(cx - ax * scale);
        const dy = Math.round(feetY - ay * scale);
        if (scaledSheet) {
          const sx = Math.round(frameIdx * srcCw * sScale);
          const sw = Math.min(Math.round(srcCw * sScale), scaledSheet.width - sx);
          const sh = Math.min(Math.round(srcCh * sScale), scaledSheet.height);
          ctx.drawImage(scaledSheet, sx, 0, sw, sh, dx, dy, dw, dh);
        } else if (!img._isSpriteHandle) {
          ctx.drawImage(img, frameIdx * srcCw, 0, srcCw, srcCh, dx, dy, dw, dh);
        }
      } else {
        ctx.save();
        ctx.translate(cx, feetY);
        ctx.scale(otter.squashX, otter.squashY);
        if (scaledSheet) {
          const sx = Math.round(frameIdx * srcCw * sScale);
          const sw = Math.min(Math.round(srcCw * sScale), scaledSheet.width - sx);
          const sh = Math.min(Math.round(srcCh * sScale), scaledSheet.height);
          ctx.drawImage(scaledSheet, sx, 0, sw, sh, -ax * scale, -ay * scale, dw, dh);
        } else if (!img._isSpriteHandle) {
          ctx.drawImage(img, frameIdx * srcCw, 0, srcCw, srcCh, -ax * scale, -ay * scale, dw, dh);
        }
        ctx.restore();
      }
      return;
    }

    ctx.save();
    ctx.translate(cx, feetY);
    ctx.scale(otter.squashX, otter.squashY);

    if (otter.state === 'stumble') {
      ctx.rotate(-0.18 + Math.sin(simTime * 40) * 0.12);
    } else if (otter.state === 'jump' || otter.state === 'bounce') {
      ctx.rotate(-0.1);
    } else if (otter.state === 'fast_drop') {
      ctx.rotate(0.22);
    }

    ctx.strokeStyle = SF_PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Tail
    const tailWag = Math.sin(otter.runCycle * 1.8) * 0.2;
    ctx.fillStyle = '#c85a17';
    ctx.beginPath();
    ctx.ellipse(-20, -16, 14, 5.5, -0.25 + tailWag, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Legs
    const stride = otter.onGround ? Math.sin(otter.runCycle * 2.2) * 11 : 7;
    ctx.strokeStyle = '#9a4312';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-5, -14);
    ctx.lineTo(-5 + stride, -2);
    ctx.moveTo(6, -14);
    ctx.lineTo(6 - stride, -2);
    ctx.stroke();

    // Official orange Devin otter body
    ctx.strokeStyle = SF_PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.fillStyle = '#ea6e1f';
    ctx.beginPath();
    ctx.roundRect(-14, -40, 28, 30, 11);
    ctx.fill();
    ctx.stroke();

    // White belly patch
    ctx.fillStyle = '#fff5e6';
    ctx.beginPath();
    ctx.ellipse(3, -24, 7.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing PR Parcel tucked under arm!
    ctx.fillStyle = '#2dd4bf';
    ctx.fillRect(3, -32, 18, 13);
    ctx.strokeRect(3, -32, 18, 13);
    ctx.fillStyle = '#042f2e';
    ctx.font = 'bold 8px monospace';
    ctx.fillText('PR', 6, -23);

    // Head
    ctx.fillStyle = '#ea6e1f';
    ctx.beginPath();
    ctx.arc(2, -49, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ears
    ctx.beginPath();
    ctx.arc(-9, -58, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(11, -58, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // White muzzle
    ctx.fillStyle = '#fff8ee';
    ctx.beginPath();
    ctx.ellipse(7, -46, 8.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Nose & Eye
    ctx.fillStyle = SF_PALETTE.ink;
    ctx.beginPath();
    ctx.ellipse(11, -48, 3, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(6, -52, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawBug(ctx, bug, otter, simTime) {
    const animName = bug.snapTimer > 0 || otter.state === 'caught' ? 'tackle' : 'run';
    const animDef = this.spritesAtlas?.bug?.animations?.[animName];
    const img = this.spriteImgs.get(`bug:${animName}`);
    if (img && animDef) {
      const [cw, ch] = this.spritesAtlas.bug.cell || [512, 320];
      const [ax, ay] = this.spritesAtlas.bug.anchor || [256, 300];
      const fps = animDef.fps || 14;
      const frameIdx = Math.floor(simTime * fps) % animDef.frames;
      const scale = this._getBugScale();
      const sheetScale = this._getSheetScale(img);
      const srcCw = cw * sheetScale;
      const srcCh = ch * sheetScale;
      const imgScale = scale / sheetScale;
      // On portrait phones, keep the Bug's head and claws visible on screen without overlapping the otter's back
      const drawX = this._lastIsPortrait
        ? Math.min(otter.x - 120, Math.max(bug.x, (this._lastCamX || 0) + 12))
        : bug.x;
      const dw = Math.round(cw * scale);
      const dh = Math.round(ch * scale);
      const dx = Math.round(drawX - ax * scale);
      const dy = Math.round(bug.y + 46 - ay * scale);
      const scaledSheet = this._getScaledSprite(img, imgScale);
      const sScale = scaledSheet
        ? (this._scaledSpriteCache.get(img)?.scale ?? (Math.abs(imgScale - 1) >= 0.01 ? imgScale : 1))
        : 1;
      if (scaledSheet) {
        const sx = Math.round(frameIdx * srcCw * sScale);
        const sw = Math.min(Math.round(srcCw * sScale), scaledSheet.width - sx);
        const sh = Math.min(Math.round(srcCh * sScale), scaledSheet.height);
        ctx.drawImage(scaledSheet, sx, 0, sw, sh, dx, dy, dw, dh);
      } else if (!img._isSpriteHandle) {
        ctx.drawImage(img, frameIdx * srcCw, 0, srcCw, srcCh, dx, dy, dw, dh);
      }
      return;
    }

    ctx.save();
    ctx.translate(bug.x, bug.y + 22);
    ctx.strokeStyle = SF_PALETTE.ink;
    ctx.lineWidth = 2.6;

    // Orange warning glow
    const glow = 0.22 + 0.14 * Math.sin(simTime * 18);
    ctx.fillStyle = `rgba(249, 115, 22, ${glow})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 52, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny keyboard-key legs!
    for (let i = -2; i <= 2; i += 1) {
      const step = Math.sin(simTime * 28 + i * 1.4) * 7;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(i * 13 - 4 + step * 0.4, 18, 9, 9);
      ctx.strokeRect(i * 13 - 4 + step * 0.4, 18, 9, 9);
    }

    // Shiny dark shell
    ctx.fillStyle = '#1e1b2e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 38, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Orange warning ridges
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-8, -2, 20, -0.8, 0.8);
    ctx.stroke();

    // Error-dialog eyes
    ctx.fillStyle = '#f43f5e';
    ctx.strokeStyle = SF_PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.fillRect(12, -13, 14, 11);
    ctx.strokeRect(12, -13, 14, 11);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('!', 17, -4);

    // Snapping mandibles
    const snap = Math.abs(Math.sin(simTime * (bug.snapTimer > 0 ? 34 : 18))) * 8;
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(33, 3);
    ctx.lineTo(48, -3 - snap);
    ctx.moveTo(33, 10);
    ctx.lineTo(48, 15 + snap);
    ctx.stroke();

    ctx.restore();
  }

  _drawParticles(ctx) {
    if (this.particles.length === 0) return;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawPopups(ctx) {
    if (this.popups.length === 0) return;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < this.popups.length; i += 1) {
      const pop = this.popups[i];
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = SF_PALETTE.ink;
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  _drawDebugOverlay(ctx, level, otter, bug) {
    ctx.save();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    ctx.strokeRect(otter.x, otter.y, otter.w, otter.h);
    ctx.strokeStyle = '#ef4444';
    ctx.strokeRect(bug.x - 36, bug.y, 72, 46);
    if (level.deliveryZone) {
      const d = level.deliveryZone;
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect(d.x, d.y, d.w, d.h);
    }
    ctx.restore();
  }
}
