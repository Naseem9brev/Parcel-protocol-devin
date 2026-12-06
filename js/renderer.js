import { SF_PALETTE } from './config.js';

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
    this._filmGate = null;
    this._bgInFlight = 0;
    this._bgQueue = [];
  }

  setFilmGate(gate) {
    this._filmGate = gate;
  }

  releaseFilmGate() {
    this._filmGate = null;
    this._drainBgQueue();
  }

  _drainBgQueue() {
    while (this._bgQueue.length > 0) {
      const filmActive = !!this._filmGate?.isActive();
      if (filmActive && this._bgInFlight > 0) break;
      const next = this._bgQueue.shift();
      next();
      if (filmActive) break;
    }
  }

  async _loadImage(src, priority = 'auto') {
    const gated = priority === 'low' && this._filmGate?.isActive();
    if (gated) {
      if (this._bgInFlight > 0) {
        await new Promise((resolve) => this._bgQueue.push(resolve));
      }
      this._bgInFlight += 1;
      try {
        if (this._filmGate?.isActive()) {
          await this._filmGate.waitForPanelIdle();
        }
        const effectivePriority = this._filmGate?.isActive() ? priority : 'auto';
        return await new Promise((resolve) => {
          const img = new Image();
          if (effectivePriority === 'high' || effectivePriority === 'low') {
            img.fetchPriority = effectivePriority;
          }
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });
      } finally {
        this._bgInFlight = Math.max(0, this._bgInFlight - 1);
        this._drainBgQueue();
      }
    }
    return new Promise((resolve) => {
      const img = new Image();
      if (priority === 'high' || priority === 'low') {
        img.fetchPriority = priority;
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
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
      ['otter_idle.webp', this._loadImage('assets/sprites/otter_idle.webp', priority)],
      ['otter_run.webp', this._loadImage('assets/sprites/otter_run.webp', priority)],
      ['otter_jump.webp', this._loadImage('assets/sprites/otter_jump.webp', priority)],
      ['otter_fall.webp', this._loadImage('assets/sprites/otter_fall.webp', priority)],
      ['bug_run.webp', this._loadImage('assets/sprites/bug_run.webp', priority)]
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
          const openingOtterAnims = new Set(['idle', 'run', 'jump', 'fall']);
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
            openingSpritePreloads.get(file) || this._loadImage(`assets/sprites/${file}`, priority);
          const jobs = [];
          for (const [k, def] of criticalOtter) {
            jobs.push(
              loadOpeningSprite(def.file).then((img) => {
                if (img) this.spriteImgs.set(`otter:${k}`, img);
                tick();
              })
            );
          }
          for (const [k, def] of criticalBug) {
            jobs.push(
              loadOpeningSprite(def.file).then((img) => {
                if (img) this.spriteImgs.set(`bug:${k}`, img);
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

  async loadCityAssets(city, priority = 'auto', onProgress = null) {
    this.activeCity = city;
    const urls = [];
    if (city?.assets?.skylineFar) urls.push(city.assets.skylineFar);
    if (city?.assets?.skylineMid) urls.push(city.assets.skylineMid);
    for (const url of Object.values(city?.assets?.props || {})) {
      if (url) urls.push(url);
    }
    const pending = urls.filter((u) => !this.cityImgCache.has(u));
    if (pending.length > 0) {
      let done = 0;
      await Promise.all(
        pending.map(async (url) => {
          const img = await this._loadImage(url, priority);
          this.cityImgCache.set(url, img);
          done += 1;
          onProgress?.(done / pending.length);
        })
      );
    } else {
      onProgress?.(1);
    }
    if (city?.id === 'sf') {
      if (city.assets?.skylineFar) this.skylineFarImg = this.cityImgCache.get(city.assets.skylineFar) || this.skylineFarImg;
      if (city.assets?.skylineMid) this.skylineMidImg = this.cityImgCache.get(city.assets.skylineMid) || this.skylineMidImg;
    }
    if (city?.id) {
      if (!this.loadedCityIds) this.loadedCityIds = new Set();
      this.loadedCityIds.add(city.id);
    }
  }

  isCityAssetsReady(cityId) {
    return Boolean(this.loadedCityIds && this.loadedCityIds.has(cityId));
  }

  _getCityProp(name) {
    const url = this.activeCity?.assets?.props?.[name];
    return url ? this.cityImgCache.get(url) || null : null;
  }

  loadDeferredAssets() {
    if (this._deferredPromise) return this._deferredPromise;
    this._deferredStarted = true;
    this.deferredSpritesReady = false;
    const priorityOrder = [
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
      'otter:celebrate'
    ];
    const rank = (e) => {
      const idx = priorityOrder.indexOf(`${e.who}:${e.key}`);
      return idx === -1 ? 99 : idx;
    };
    const ordered = [...(this._deferredEntries || [])].sort((a, b) => rank(a) - rank(b));
    this._deferredPromise = (async () => {
      for (const item of ordered) {
        const mapKey = `${item.who}:${item.key}`;
        if (this.spriteImgs.has(mapKey)) continue;
        const img = await this._loadImage(`assets/sprites/${item.def.file}`);
        if (img) this.spriteImgs.set(mapKey, img);
      }
      try {
        const res = await fetch('assets/engineer/engineer_atlas.json');
        if (res.ok) {
          this.engineerAtlas = await res.json();
          this.engineerImg = await this._loadImage(`assets/engineer/${this.engineerAtlas.image || 'engineer_atlas.webp'}`);
        }
      } catch {}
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
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const pop of this.popups) {
      pop.y -= 48 * dt;
      pop.life -= dt;
    }
    this.popups = this.popups.filter((pop) => pop.life > 0);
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
    const { scale, worldW, worldH, camX, camY, isPortrait } = this.computeCamera(viewW, viewH, otter, level);
    this._lastIsPortrait = isPortrait;
    this._lastCamX = camX;

    const sx = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(sx, sy - camY);

    // 1. Sky & San Francisco Parallax Backdrop (fills full viewport edge-to-edge on portrait phones)
    this._drawSkyAndParallax(ctx, camX, camY, worldW, worldH, simTime, level);

    // 2. World space
    ctx.save();
    ctx.translate(-camX, 0);

    // Non-colliding roof decor behind platforms
    this._drawDecor(ctx, level.decor, camX, worldW, 'back');

    // Platforms & vault obstacles
    this._drawPlatforms(ctx, level.platforms, camX, worldW);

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
    this._drawDeliveryZone(ctx, level.deliveryZone, level.decor, simTime);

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
    const topY = Math.min(-360, camY - 120);
    const botY = Math.max(1080, camY + worldH + 160);
    const skyStops = level?.bindings?.sky?.stops;
    const grad = ctx.createLinearGradient(0, 0, 0, 720);
    let bottomSkyColor = '#A8D8CE';
    if (Array.isArray(skyStops) && skyStops.length >= 2) {
      for (const st of skyStops) {
        const t = Math.max(0, Math.min(1, (st.y ?? 0) / 720));
        grad.addColorStop(t, st.color);
      }
      bottomSkyColor = skyStops[skyStops.length - 1].color;
    } else {
      grad.addColorStop(0, '#58B6A5');
      grad.addColorStop(0.55, '#8FD4C8');
      grad.addColorStop(1, '#A8D8CE');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, topY, worldW, botY - topY);

    const farUrl = this.activeCity?.assets?.skylineFar;
    const midUrl = this.activeCity?.assets?.skylineMid;
    const farImg = (farUrl && this.cityImgCache.get(farUrl)) || this.skylineFarImg;
    const midImg = (midUrl && this.cityImgCache.get(midUrl)) || this.skylineMidImg;

    // Distant skyline strip (4096x320 at 0.18 parallax)
    if (farImg) {
      const tileW = 4096;
      const tileH = 320;
      const offset = -(((camX + 400) * 0.18) % tileW);
      const y = 120;
      for (let x = offset - tileW; x < worldW + tileW; x += tileW) {
        ctx.drawImage(farImg, x, y, tileW, tileH);
      }
    }

    // Mid-ground buildings parallax (two offset copies per Luke's bindings so zero sky slivers reach roofs)
    if (midImg) {
      const tileW = 1024;
      const tileH = 360;
      const offsetA = -(((camX + 400) * 0.38) % tileW);
      const offsetB = -(((camX - 112) * 0.38) % tileW);
      const y = 300;
      for (let x = offsetB - tileW; x < worldW + tileW; x += tileW) {
        ctx.drawImage(midImg, x, y, tileW, tileH);
      }
      for (let x = offsetA - tileW; x < worldW + tileW; x += tileW) {
        ctx.drawImage(midImg, x, y, tileW, tileH);
      }
      if (botY > 660) {
        ctx.fillStyle = bottomSkyColor;
        ctx.fillRect(0, 660, worldW, botY - 660);
      }
    }

    // Painterly fog / atmospheric ribbons
    const fogShift = -(camX * 0.42 + simTime * 14) % 520;
    ctx.fillStyle = this.activeCity?.id === 'london' ? 'rgba(225, 205, 225, 0.22)' : 'rgba(225, 248, 245, 0.24)';
    for (let x = fogShift - 520; x < worldW + 520; x += 520) {
      ctx.beginPath();
      ctx.ellipse(x + 260, 625, 310, 46, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawDecor(ctx, decor, camX, worldW) {
    for (const d of decor) {
      if (d.x + (d.w || 80) < camX - 240 || d.x > camX + worldW + 240) continue;
      if (d.kind === 'engineer_npc' || d.kind === 'laptop_prop' || d.kind === 'ci_glow') continue;

      ctx.save();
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
      } else if (d.kind === 'tower_crane') {
        // Skipped raw strokeRect fallback so no stray orange debug box draws across bus scenes.
      } else if (d.kind === 'banner') {
        // Dropped per Yoda ruling so no start banner clips at the left edge.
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
          if (d.kind === 'autumn_fog') ctx.globalAlpha = 0.7;
          ctx.drawImage(cityDecorImg, d.x, d.y, d.w || cityDecorImg.width, d.h || cityDecorImg.height);
        }
      }
      ctx.restore();
    }
  }

  _drawPlatforms(ctx, platforms, camX, worldW) {
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.x + p.w < camX - 100 || p.x > camX + worldW + 100) continue;

      if (p.type === 'roof') {
        const roofDrawH = p.h + 520;
        const cityRoofMid = this._getCityProp('roof_mid');
        if (cityRoofMid) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(p.x, p.y, p.w, roofDrawH);
          ctx.clip();
          const tileW = 144;
          const tileH = 216;
          const variants = ['roof_mid', 'roof_mid_window', 'roof_mid_window_lit', 'roof_mid_poster'].filter((k) =>
            this._getCityProp(k)
          );
          const capL = this._getCityProp('roof_cap_left') || cityRoofMid;
          const capR = this._getCityProp('roof_cap_right') || cityRoofMid;
          const wallImg = this._getCityProp('wall_fill') || cityRoofMid;
          for (let tx = p.x; tx < p.x + p.w; tx += tileW) {
            const tileIdx = Math.floor((tx - p.x) / tileW);
            const img =
              tx === p.x
                ? capL
                : tx + tileW >= p.x + p.w
                  ? capR
                  : this._getCityProp(variants[(i + tileIdx) % variants.length]) || cityRoofMid;
            ctx.drawImage(img, tx, p.y, tileW, tileH);
            ctx.drawImage(wallImg, tx, p.y + tileH - 12, tileW, tileH);
            ctx.drawImage(wallImg, tx, p.y + tileH * 2 - 24, tileW, tileH);
          }
          ctx.restore();
        } else if (this.propsImg && this.propsAtlas?.frames?.roof_mid) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(p.x, p.y, p.w, roofDrawH);
          ctx.clip();
          const tileW = 144;
          const tileH = 216;
          const variants = ['roof_mid', 'roof_mid_window', 'roof_mid_poster'];
          for (let tx = p.x; tx < p.x + p.w; tx += tileW) {
            const tileIdx = Math.floor((tx - p.x) / tileW);
            const key =
              tx === p.x
                ? 'roof_cap_left'
                : tx + tileW >= p.x + p.w
                  ? 'roof_cap_right'
                  : variants[(i + tileIdx) % variants.length];
            this._drawProp(ctx, key, tx, p.y, tileW, tileH);
            // Extend inked building facade downward so tall portrait viewports look grounded
            this._drawProp(ctx, 'wall_fill', tx, p.y + tileH - 12, tileW, tileH);
            this._drawProp(ctx, 'wall_fill', tx, p.y + tileH * 2 - 24, tileW, tileH);
          }
          ctx.restore();
        } else {
          ctx.fillStyle = SF_PALETTE.roofBody;
          ctx.fillRect(p.x, p.y, p.w, roofDrawH);
          ctx.fillStyle = SF_PALETTE.roofTop;
          ctx.fillRect(p.x, p.y, p.w, 18);
          ctx.fillStyle = SF_PALETTE.roofTrim;
          ctx.fillRect(p.x, p.y, p.w, 4);
        }
        ctx.strokeStyle = SF_PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.strokeRect(p.x, p.y, p.w, roofDrawH);
      } else if (p.type === 'marble_column') {
        ctx.save();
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
        ctx.restore();
      } else if (p.type === 'planter_box' || p.type === 'mrt_signal' || p.type === 'solar_array') {
        ctx.save();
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
        ctx.restore();
      } else if (p.type === 'chimney_stack') {
        ctx.save();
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
        ctx.restore();
      } else {
        ctx.save();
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
        ctx.restore();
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
          ctx.save();
          ctx.globalAlpha = 0.65 + 0.25 * Math.sin(simTime * 18);
          ctx.drawImage(speedImg, m.x - 140, m.y - 18, m.w + 160, 76);
          ctx.restore();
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
        for (let sx = z.x - 240 + shift; sx < z.x + z.w; sx += 240) {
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
    for (const l of ledges) {
      if (l.x + l.w < camX - 100 || l.x > camX + worldW + 100) continue;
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

  _drawDeliveryZone(ctx, dz, decor, simTime) {
    if (!dz) return;
    const pulse = 0.55 + 0.45 * Math.sin(simTime * 6);

    // Green CI check glow
    ctx.fillStyle = `rgba(45, 212, 191, ${0.14 + pulse * 0.14})`;
    ctx.fillRect(dz.x, dz.y - 40, dz.w, dz.h + 40);

    // Archway banner
    const recipient = (this.activeCity?.recipient || 'Priya').toUpperCase();
    const bannerText = `PR DELIVERY • ${recipient}`;
    ctx.font = 'bold 14px monospace';
    const bannerW = Math.max(220, Math.ceil(ctx.measureText(bannerText).width) + 32);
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
      const drawScale = 0.25; // 288x432 -> 72x108 px on rooftop
      const anchorX = (this.engineerAtlas.anchor?.x || 144) * drawScale;
      const anchorY = (this.engineerAtlas.anchor?.y || 412) * drawScale;
      ctx.drawImage(
        this.engineerImg,
        f.x,
        f.y,
        f.w,
        f.h,
        engX - anchorX,
        feetY - anchorY,
        f.w * drawScale,
        f.h * drawScale
      );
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
    const stateMap = {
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
    let animName = stateMap[otter.state] || 'run';
    let img = this.spriteImgs.get(`otter:${animName}`);
    if (!img) {
      animName = otter.grounded ? 'run' : 'jump';
      img = this.spriteImgs.get(`otter:${animName}`);
    }
    const animDef = this.spritesAtlas?.otter?.animations?.[animName];
    if (img && animDef) {
      const [cw, ch] = this.spritesAtlas.otter.cell || [256, 256];
      const [ax, ay] = this.spritesAtlas.otter.anchor || [128, 236];
      const fps = animDef.fps || 12;
      const rawIdx = Math.floor(simTime * fps);
      const frameIdx = animDef.loop ? rawIdx % animDef.frames : Math.min(animDef.frames - 1, rawIdx % animDef.frames);
      // >= 100px tall at 1280x720 (174*0.62 = 108px) and >= 70px tall at 390x844 (174*0.88*0.4875 = 75px)
      const scale = this._lastIsPortrait ? 0.88 : 0.62;
      ctx.save();
      ctx.translate(cx, feetY);
      ctx.scale(otter.squashX, otter.squashY);
      ctx.drawImage(img, frameIdx * cw, 0, cw, ch, -ax * scale, -ay * scale, cw * scale, ch * scale);
      ctx.restore();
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
      const scale = this._lastIsPortrait ? 0.62 : 0.50;
      // On portrait phones, keep the Bug's head and claws visible on screen without overlapping the otter's back
      const drawX = this._lastIsPortrait
        ? Math.min(otter.x - 120, Math.max(bug.x, (this._lastCamX || 0) + 12))
        : bug.x;
      ctx.save();
      ctx.translate(drawX, bug.y + 46);
      ctx.drawImage(img, frameIdx * cw, 0, cw, ch, -ax * scale, -ay * scale, cw * scale, ch * scale);
      ctx.restore();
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
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawPopups(ctx) {
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = SF_PALETTE.ink;
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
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
