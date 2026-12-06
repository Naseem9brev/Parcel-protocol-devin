import { getCityById } from './cities.js';

const rawLevelCache = new Map();

export async function loadCityLevel(cityOrId) {
  const city = typeof cityOrId === 'string' ? getCityById(cityOrId) : cityOrId;
  if (rawLevelCache.has(city.id)) {
    const cached = rawLevelCache.get(city.id);
    return new LevelRuntime(cached.raw, cached.bindings, city);
  }
  const primaryBindingsUrl = city.decalsUrl || city.bindingsUrl;
  const [res, primaryRes] = await Promise.all([
    fetch(city.levelUrl),
    primaryBindingsUrl ? fetch(primaryBindingsUrl).catch(() => null) : Promise.resolve(null)
  ]);
  if (!res.ok) {
    throw new Error(`Failed to load ${city.name} level JSON: ${res.status}`);
  }
  const raw = await res.json();
  let bindings = null;
  if (primaryRes && primaryRes.ok) {
    try {
      bindings = await primaryRes.json();
    } catch {}
  } else if (city.decalsUrl && city.bindingsUrl && city.bindingsUrl !== city.decalsUrl) {
    try {
      const bindRes = await fetch(city.bindingsUrl);
      if (bindRes.ok) bindings = await bindRes.json();
    } catch {}
  }
  rawLevelCache.set(city.id, { raw, bindings });
  return new LevelRuntime(raw, bindings, city);
}

export async function loadSanFranciscoLevel() {
  return loadCityLevel('sf');
}

export class LevelRuntime {
  constructor(data, bindings = null, city = null) {
    this.data = data;
    this.bindings = bindings;
    this.city = city || getCityById('sf');
    this.decals = bindings?.decals || { chevron_stripes: [], up_arrows: [] };
    this.meta = data.meta;
    this.spawn = data.spawn;
    this.finishMarker = data.finish_marker;
    this.deliveryZone = data.delivery_zone;
    this.camera = data.camera;
    this.decor = data.decor || [];

    this.resetDynamicState();
  }

  resetDynamicState() {
    this.platforms = (this.data.platforms || []).map((p) => ({
      ...p,
      isVaultObstacle: Array.isArray(p.tags) && p.tags.includes('vault_obstacle'),
      tripped: false,
      vaultAwarded: false
    }));

    this.bouncePads = (this.data.bounce_pads || []).map((b) => ({
      ...b,
      lastTriggeredAt: -10
    }));

    this.ledges = (this.data.ledges || []).map((l) => ({
      ...l,
      usedAt: -10
    }));

    this.swingHooks = (this.data.swing_hooks || []).map((s) => ({
      ...s,
      usedAt: -10
    }));

    this.fastDropZones = (this.data.fast_drop_zones || []).map((z) => ({
      ...z,
      awarded: false
    }));

    this.movingPlatforms = (this.data.moving_platforms || []).map((m) => ({
      ...m,
      x: m.motion.from_x,
      prevX: m.motion.from_x
    }));

    this.batSwarmGates = (this.data.bat_swarm_gates || []).map((g) => ({
      ...g,
      isOpen: true,
      cycleT: 0,
      lastHitAt: -10,
      cleared: false
    }));

    this.windGustZones = (this.data.wind_gust_zones || []).map((z) => ({
      ...z
    }));

    this.neonSigns = (this.data.signature_mechanics?.neon_signs || []).map((s) => ({
      ...s,
      isOn: true,
      cycleMs: 0
    }));

    this.pickups = (this.data.pickups || []).map((p) => ({
      ...p,
      collected: false
    }));
  }

  updateMovingPlatforms(simTime) {
    for (const m of this.movingPlatforms) {
      m.prevX = m.x;
      const { from_x: fromX, to_x: toX, period_s: period, phase = 0 } = m.motion;
      const wave = 0.5 - 0.5 * Math.cos(((simTime / period) * Math.PI * 2) + phase);
      m.x = fromX + (toX - fromX) * wave;
    }

    for (const g of this.batSwarmGates) {
      const period = g.period_s || 4.0;
      const phase = g.phase_s || 0;
      const t = (((simTime + phase) % period) + period) % period;
      g.cycleT = t;
      g.isOpen = t < (g.open_s || 2.0);
    }

    for (const s of this.neonSigns) {
      const periodMs = s.period_ms || 2400;
      const phaseMs = s.phase_ms || 0;
      const dutyMs = s.duty_ms || 1400;
      const tMs = (((simTime * 1000) + phaseMs) % periodMs + periodMs) % periodMs;
      s.cycleMs = tMs;
      s.isOn = tMs < dutyMs;
    }
  }

  getSegmentAtX(x) {
    const segs = this.meta.segments || [];
    for (let i = segs.length - 1; i >= 0; i -= 1) {
      if (x >= segs[i].x0) return segs[i];
    }
    return segs[0] || { id: 'A', name: 'Rooftop warm-up', x0: 0, x1: 7000 };
  }

  getTargetSpeedAtX(x) {
    const profile = this.meta.run_speed_profile || [];
    for (let i = profile.length - 1; i >= 0; i -= 1) {
      if (x >= profile[i].from_x) return profile[i].speed_px_s;
    }
    return 350;
  }

  getProgress(x) {
    const startX = this.spawn.x;
    const endX = this.deliveryZone.x;
    return Math.max(0, Math.min(1, (x - startX) / Math.max(1, endX - startX)));
  }
}
