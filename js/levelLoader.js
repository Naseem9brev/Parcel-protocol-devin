export async function loadSanFranciscoLevel() {
  const [res, decalsRes] = await Promise.all([
    fetch('levels/sf_rooftop_greybox_v1.json'),
    fetch('levels/sf_rooftop_decals_v1.json').catch(() => null)
  ]);
  if (!res.ok) {
    throw new Error(`Failed to load SF level JSON: ${res.status}`);
  }
  const raw = await res.json();
  let bindings = null;
  if (decalsRes && decalsRes.ok) {
    try {
      bindings = await decalsRes.json();
    } catch {}
  } else {
    try {
      const bindRes = await fetch('levels/sf_rooftop_art_bindings_v1.json');
      if (bindRes.ok) bindings = await bindRes.json();
    } catch {}
  }
  return new LevelRuntime(raw, bindings);
}

export class LevelRuntime {
  constructor(data, bindings = null) {
    this.data = data;
    this.bindings = bindings;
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
