import { getCityById } from './cities.js';

const rawLevelCache = new Map();

export async function loadCityLevel(cityOrId, waitForBindings = null) {
  const city = typeof cityOrId === 'string' ? getCityById(cityOrId) : cityOrId;
  if (rawLevelCache.has(city.id)) {
    const cached = rawLevelCache.get(city.id);
    return new LevelRuntime(cached.raw, cached.bindings, city);
  }
  const primaryBindingsUrl = city.decalsUrl || city.bindingsUrl;
  const deferBindings = !!waitForBindings && !city.decalsUrl && !!primaryBindingsUrl;
  let bindingsAborted = false;
  const [res, primaryRes] = await Promise.all([
    fetch(city.levelUrl),
    primaryBindingsUrl
      ? (async () => {
          if (deferBindings) {
            const shouldContinue = await waitForBindings();
            if (shouldContinue === false) {
              bindingsAborted = true;
              return null;
            }
          }
          return fetch(primaryBindingsUrl).catch(() => null);
        })()
      : Promise.resolve(null)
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
  } else if (!bindingsAborted && city.decalsUrl && city.bindingsUrl && city.bindingsUrl !== city.decalsUrl) {
    try {
      const bindRes = await fetch(city.bindingsUrl);
      if (bindRes.ok) bindings = await bindRes.json();
    } catch {}
  }
  if (!bindingsAborted) {
    rawLevelCache.set(city.id, { raw, bindings });
  }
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

    const roofs = this.platforms.filter((p) => p.type === 'roof');
    this.movingPlatforms = (this.data.moving_platforms || []).map((m) => {
      const fromX = m.motion.from_x;
      const prevRoof = roofs
        .filter((p) => p.x + p.w <= fromX + 200)
        .sort((a, b) => (b.x + b.w) - (a.x + a.w))[0];
      const nextRoof = roofs
        .filter((p) => p.x >= fromX + 100)
        .sort((a, b) => a.x - b.x)[0];
      const takeoffX = prevRoof ? prevRoof.x + prevRoof.w : fromX - 40;
      const landX = nextRoof ? nextRoof.x : fromX + 400;
      // Yoda London Ruling 7: bus roof sits above next roof height so stepping off front lands on top cleanly without stumbling
      const alignedY =
        m.type === 'moving_bus_roof' && nextRoof ? Math.min(m.y, nextRoof.y) - 18 : m.y;

      // Yoda London Ruling 6: every bus pit gets a forgiving catch ledge so no arrival time is fatal
      if (m.type === 'moving_bus_roof' && landX > takeoffX + 40) {
        const hasExistingCatch = this.ledges.some(
          (l) => /catch_ledge|practice/i.test(l.id || '') && l.x <= takeoffX + 20 && l.x + l.w >= landX - 20
        );
        if (!hasExistingCatch) {
          const ledgeY = Math.max(prevRoof ? prevRoof.y : alignedY, nextRoof ? nextRoof.y : alignedY) + 52;
          this.ledges.push({
            id: `${m.id}_catch_ledge`,
            x: takeoffX - 8,
            y: ledgeY,
            w: landX - takeoffX + 16,
            h: 18,
            tags: ['practice', 'bus_catch_ledge', 'A'],
            usedAt: -10
          });
        }
      }

      const startsAheadOfEdge = fromX > takeoffX;
      const syncApproachX =
        m.arrival_sync?.policy === 'otter_arrival' && Number.isFinite(m.arrival_sync.approach_x)
          ? m.arrival_sync.approach_x
          : null;
      return {
        ...m,
        y: alignedY,
        x: fromX,
        prevX: fromX,
        takeoffX,
        landX,
        triggerX: syncApproachX !== null ? syncApproachX : (startsAheadOfEdge ? takeoffX - 40 : takeoffX - 180),
        boardHoldS: syncApproachX !== null ? 0.30 : (startsAheadOfEdge ? 0.25 : 0.20),
        triggeredAt: null
      };
    });

    // Ensure every bus catch ledge overlaps its landing roof and sits within step-up range so running off or late taps survive cleanly
    for (const l of this.ledges) {
      if (!/bus_catch_ledge/i.test(l.id || '')) continue;
      const nextRoof = roofs
        .filter((p) => p.x >= l.x + l.w - 40)
        .sort((a, b) => a.x - b.x)[0];
      if (nextRoof) {
        if (l.y > nextRoof.y + 12) l.y = nextRoof.y + 12;
        l.w = Math.max(l.w, nextRoof.x - l.x + 28);
      }
    }

    this.batSwarmGates = (this.data.bat_swarm_gates || []).map((g) => {
      const gateRoof = roofs.find(
        (p) => g.x >= p.x && g.x <= p.x + p.w + 20 && Math.abs(p.y - (g.y + g.h)) <= 40
      );
      const syncTriggerX =
        g.arrival_sync?.policy === 'otter_arrival' && Number.isFinite(g.arrival_sync.approach_x)
          ? g.arrival_sync.approach_x
          : Math.max(gateRoof ? gateRoof.x + 20 : g.x - 240, g.x - 240);
      return {
        ...g,
        isOpen: true,
        cycleT: 0,
        lastHitAt: -10,
        cleared: false,
        crossing: false,
        hitDuringCrossing: false,
        triggerX: syncTriggerX,
        triggeredAt: null
      };
    });

    this.windGustZones = (this.data.wind_gust_zones || []).map((z) => ({
      ...z
    }));

    this.neonSigns = (this.data.signature_mechanics?.neon_signs || []).map((s) => {
      const syncTriggerX =
        s.arrival_sync?.policy === 'otter_arrival' && Number.isFinite(s.arrival_sync.approach_x)
          ? Math.max(s.arrival_sync.approach_x, s.x - 160)
          : s.x - 520;
      return {
        ...s,
        isOn: true,
        cycleMs: 0,
        triggerX: syncTriggerX,
        triggeredAt: null
      };
    });

    this.pickups = (this.data.pickups || []).map((p) => ({
      ...p,
      collected: false
    }));
  }

  updateMovingPlatforms(simTime, playerX = null) {
    for (const m of this.movingPlatforms) {
      m.prevX = m.x;
      const { from_x: fromX, to_x: toX, period_s: period, phase = 0 } = m.motion;
      // Yoda Ruling 5 & London Ruling 6: sync timed moving platforms (buses, trains, lifts) to player approach
      if (playerX !== null) {
        if (m.triggeredAt === null) {
          if (playerX >= m.triggerX) {
            m.triggeredAt = simTime;
          } else {
            m.x = fromX;
            continue;
          }
        }
        const localT = Math.max(0, simTime - m.triggeredAt - (m.boardHoldS ?? 0.25));
        const wave = 0.5 - 0.5 * Math.cos((localT / period) * Math.PI * 2);
        m.x = fromX + (toX - fromX) * wave;
      } else {
        const wave = 0.5 - 0.5 * Math.cos(((simTime / period) * Math.PI * 2) + phase);
        m.x = fromX + (toX - fromX) * wave;
      }
    }

    for (const g of this.batSwarmGates) {
      const period = g.period_s || 4.0;
      const openS = g.open_s || 2.0;
      // Yoda Austin Ruling 1 & Rule 5: start bat gate cycle when player nears so steady pace arrives open
      if (playerX !== null) {
        if (g.triggeredAt === null) {
          if (playerX >= g.triggerX) {
            g.triggeredAt = simTime;
          } else {
            g.cycleT = 0;
            g.isOpen = true;
            continue;
          }
        }
        const t = (((simTime - g.triggeredAt) % period) + period) % period;
        g.cycleT = t;
        g.isOpen = t < openS;
      } else {
        const phase = g.phase_s || 0;
        const t = (((simTime + phase) % period) + period) % period;
        g.cycleT = t;
        g.isOpen = t < openS;
      }
    }

    for (const s of this.neonSigns) {
      const periodMs = s.period_ms || 2400;
      const dutyMs = s.duty_ms || 1400;
      // Yoda Rule 5: sync blinking neon sign platforms to player approach so steady pace arrives solid
      if (playerX !== null) {
        if (s.triggeredAt === null) {
          if (playerX >= s.triggerX) {
            s.triggeredAt = simTime;
          } else {
            s.cycleMs = 0;
            s.isOn = true;
            continue;
          }
        }
        const tMs = (((simTime - s.triggeredAt) * 1000) % periodMs + periodMs) % periodMs;
        s.cycleMs = tMs;
        s.isOn = tMs < dutyMs;
      } else {
        const phaseMs = s.phase_ms || 0;
        const tMs = (((simTime * 1000) + phaseMs) % periodMs + periodMs) % periodMs;
        s.cycleMs = tMs;
        s.isOn = tMs < dutyMs;
      }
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
