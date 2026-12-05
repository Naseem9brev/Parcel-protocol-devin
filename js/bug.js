import { BUG_CONFIG } from './config.js';

/**
 * Software Bug chaser with rubber-band pressure & 4 proximity states:
 * distant -> skittering -> snapping -> critical
 */
export class BugChaser {
  constructor() {
    this.reset(80, 627);
  }

  reset(spawnX, spawnFeetY) {
    this.gap = BUG_CONFIG.startGap;
    this.targetGap = BUG_CONFIG.startGap;
    this.x = spawnX - this.gap;
    this.y = spawnFeetY - 46;
    this.animTime = 0;
    this.snapTimer = 0;
    this.skidding = false;
  }

  onStumble() {
    this.targetGap = Math.max(BUG_CONFIG.minGap, this.targetGap - BUG_CONFIG.stumbleSurge);
    this.snapTimer = 0.6;
  }

  onCleanMove(kind) {
    let push = BUG_CONFIG.cleanPushback;
    if (kind === 'bounce') push = BUG_CONFIG.bouncePushback;
    if (kind === 'swing') push = BUG_CONFIG.swingPushback;
    this.targetGap = Math.min(BUG_CONFIG.maxGap, this.targetGap + push);
  }

  getDangerRatio() {
    const span = BUG_CONFIG.maxGap - BUG_CONFIG.catchThreshold;
    return Math.max(0, Math.min(1, 1 - (this.gap - BUG_CONFIG.catchThreshold) / span));
  }

  getProximityState() {
    const r = this.getDangerRatio();
    if (r >= 0.78) return 'critical';
    if (r >= 0.52) return 'snapping';
    if (r >= 0.28) return 'skittering';
    return 'distant';
  }

  update(dt, otter, segCreepMult = 1.0) {
    this.animTime += dt;
    this.snapTimer = Math.max(0, this.snapTimer - dt);

    if (this.skidding) {
      this.x += 90 * dt;
      return false;
    }

    const creep = BUG_CONFIG.baseCreepRate * segCreepMult;
    this.targetGap = Math.max(BUG_CONFIG.minGap, this.targetGap - creep * dt);

    // Rubber-band smoothing so one mistake is dramatic, not hopeless
    this.gap += (this.targetGap - this.gap) * Math.min(1, dt * 4.8);
    this.x = otter.x - this.gap;

    const desiredY = Math.min(640, otter.y + otter.h - 46);
    this.y += (desiredY - this.y) * Math.min(1, dt * 7.5);

    return this.gap <= BUG_CONFIG.catchThreshold;
  }
}
