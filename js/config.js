export const WORLD_HEIGHT = 540;
export const GROUND_Y = 446;
export const FIXED_DT = 1 / 60;

export const PHYSICS = {
  baseSpeed: 318,
  maxSpeed: 428,
  gravity: 2050,
  jumpVelocity: -705,
  jumpCutMultiplier: 0.48,
  bounceVelocity: -860,
  bounceSpeedBoost: 95,
  fastFallVelocity: 880,
  coyoteTime: 0.125,
  jumpBufferTime: 0.145,
  ledgeHangMaxTime: 0.72,
  ledgePullDuration: 0.17,
  swingGrabRadius: 72,
  swingLength: 88,
  swingAngularSpeed: 3.1,
  swingReleaseVxBoost: 110,
  swingReleaseVy: -610,
  stumbleDuration: 0.48,
  stumbleSpeedFactor: 0.56,
  slowZoneFactor: 0.68,
  otterW: 38,
  otterH: 60,
  cameraLeadRatio: 0.24
};

export const BUG_CONFIG = {
  startGap: 245,
  minGap: 16,
  maxGap: 290,
  baseCreepRate: 3.2,
  stumbleSurge: 72,
  openingStumbleSurge: 42,
  openingGraceSec: 15.0,
  openingFloorGap: 44,
  slowZoneSurge: 38,
  cleanPushback: 20,
  bouncePushback: 26,
  swingPushback: 34,
  catchThreshold: 26
};

export const SCORING = {
  commitPoints: 100,
  fixupPoints: 250,
  chainStepBonus: 50,
  chainCap: 250,
  noHitBonus: 1000,
  targetClearSeconds: 75,
  timeBonusBase: 1500
};

export const SF_SEGMENTS = [
  { id: 'A', name: 'Rooftop Warm-Up', startPct: 0.0, speedAdd: 0, bugCreepMult: 0.55 },
  { id: 'B', name: 'Clutter Chain', startPct: 0.25, speedAdd: 30, bugCreepMult: 1.05 },
  { id: 'C', name: 'Crane Yard', startPct: 0.55, speedAdd: 62, bugCreepMult: 1.3 },
  { id: 'D', name: 'Delivery Sprint', startPct: 0.80, speedAdd: 92, bugCreepMult: 1.55 }
];

export const SF_PALETTE = {
  skyTop: '#24344d',
  skyBottom: '#6a7c8f',
  fog: 'rgba(220, 229, 238, 0.24)',
  farHill: '#394b61',
  midBuilding: '#4c5b6e',
  roofTop: '#c96a3a',
  roofBody: '#7e3b24',
  roofTrim: '#f0a06b',
  ink: '#1b1412',
  interactable: '#2dd4bf',
  interactableGlow: '#5eead4',
  hazard: '#f43f5e',
  warning: '#f97316'
};
