import { FIXED_DT, BUG_CONFIG, SCORING, SF_SEGMENTS } from './config.js';
import { CITIES, getCityById, getNextCity, isCityBuilt, isCityCompleted, isCityUnlocked } from './cities.js';
import {
  getCityStats,
  loadSave,
  markCinematicSeen,
  markJumpHintSeen,
  recordDeliveryResult,
  setLastCityId,
  setSoundPreference
} from './storage.js';
import { sound } from './audio.js';
import { InputController } from './input.js';
import { OpeningCinematic } from './cinematic.js';
import { loadCityLevel } from './levelLoader.js';
import { OtterPlayer } from './otter.js';
import { BugChaser } from './bug.js';
import { GameRenderer } from './renderer.js';

const params = new URLSearchParams(window.location.search);
const FORCE_SKIP_CINEMATIC = params.get('skipCinematic') === '1';
const INITIAL_DEBUG = params.get('debug') === '1';
const UNLOCK_ALL_CITIES = params.get('unlockAll') === '1';
const REQUESTED_CITY = (params.get('city') || '').trim().toLowerCase();
const SLOWMO_SCALE = Math.max(0.25, Math.min(2, Number(params.get('slowmo') || 1)));

const els = {
  canvas: document.getElementById('game-canvas'),
  dangerVignette: document.getElementById('danger-vignette'),
  hud: document.getElementById('hud'),
  hudCity: document.getElementById('hud-city'),
  hudSegment: document.getElementById('hud-segment'),
  hudProgress: document.getElementById('hud-progress'),
  hudBugState: document.getElementById('hud-bug-state'),
  hudBugBar: document.getElementById('hud-bug-bar'),
  hudTime: document.getElementById('hud-time'),
  hudScore: document.getElementById('hud-score'),
  btnMute: document.getElementById('btn-mute'),
  btnPause: document.getElementById('btn-pause'),
  cinematicUi: document.getElementById('cinematic-ui'),
  cinematicBadge: document.getElementById('cinematic-panel-badge'),
  cinematicCaption: document.getElementById('cinematic-caption'),
  cinematicProgress: document.getElementById('cinematic-progress-bar'),
  btnSkipCinematic: document.getElementById('btn-skip-cinematic'),
  deliveryCardUi: document.getElementById('delivery-card-ui'),
  cardHqChip: document.getElementById('card-hq-chip'),
  cardDurationChip: document.getElementById('card-duration-chip'),
  deliveryMissionText: document.getElementById('delivery-mission-text'),
  citySelector: document.getElementById('city-selector'),
  cardBestScore: document.getElementById('card-best-score'),
  cardBestTime: document.getElementById('card-best-time'),
  btnStartRun: document.getElementById('btn-start-run'),
  rooftopLoadWrap: document.getElementById('rooftop-load-wrap'),
  rooftopLoadBar: document.getElementById('rooftop-load-bar'),
  btnReplayIntro: document.getElementById('btn-replay-intro'),
  countdownUi: document.getElementById('countdown-ui'),
  countdownText: document.getElementById('countdown-text'),
  stageBanner: document.getElementById('stage-banner'),
  stageBannerTitle: document.getElementById('stage-banner-title'),
  stageBannerSub: document.getElementById('stage-banner-sub'),
  gameplayHint: document.getElementById('gameplay-hint'),
  pauseUi: document.getElementById('pause-ui'),
  pauseMissionText: document.getElementById('pause-mission-text'),
  btnResume: document.getElementById('btn-resume'),
  btnRestartPause: document.getElementById('btn-restart-pause'),
  btnCardPause: document.getElementById('btn-card-pause'),
  resultUi: document.getElementById('result-ui'),
  resultBadge: document.getElementById('result-badge'),
  resultTitle: document.getElementById('result-title'),
  resultNewBest: document.getElementById('result-new-best'),
  resultSubtitle: document.getElementById('result-subtitle'),
  resTime: document.getElementById('res-time'),
  resScore: document.getElementById('res-score'),
  resBest: document.getElementById('res-best'),
  resBreakdown: document.getElementById('res-breakdown'),
  btnRetry: document.getElementById('btn-retry'),
  btnNextCity: document.getElementById('btn-next-city'),
  btnBackCard: document.getElementById('btn-back-card'),
  touchControls: document.getElementById('touch-controls'),
  touchAction: document.getElementById('touch-action'),
  rotateHint: document.getElementById('rotate-hint'),
  rotateOverlay: document.getElementById('rotate-overlay'),
  btnContinuePortrait: document.getElementById('btn-continue-portrait'),
  resultBugBadge: document.getElementById('result-bug-badge')
};

const ctx = els.canvas.getContext('2d', { alpha: false });
const input = new InputController(els.canvas, els.touchAction);
let cinematic = new OpeningCinematic();
const otter = new OtterPlayer();
const bug = new BugChaser();
const renderer = new GameRenderer();

let level = null;
let save = loadSave();
function resolveInitialCity() {
  if (REQUESTED_CITY && isCityBuilt(REQUESTED_CITY)) {
    return getCityById(REQUESTED_CITY);
  }
  if (save.lastCityId && isCityBuilt(save.lastCityId)) {
    return getCityById(save.lastCityId);
  }
  return getCityById('sf');
}
let activeCity = resolveInitialCity();
let cityLoadPromise = null;
let mode = 'loading'; // loading | cinematic | delivery_card | countdown | playing | paused | result
let debugMode = INITIAL_DEBUG;

let simTime = 0;
let runTime = 0;
let countdownTimer = 0;
let tackleBeatTimer = 0;
let handoffBeatTimer = 0;
let bannerTimer = 0;
let hintTimer = 0;
let wideGapHintShown = Boolean(save.jumpHintSeen);
let firstWideGapTakeoffX = null;
let stageAThirdObstacleX = 0;
let stageASnapshot = null;
let scoreAnimRaf = null;
let lastSegmentId = 'A';
let pickupScore = 0;
let parkourScore = 0;
let usedTestDeliveryHook = false;
let lastFrameTs = 0;
let accumulator = 0;
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let portraitPaused = false;
let portraitOverride = false;
let tabHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

// Adaptive render resolution (drops backing DPR on slow frames for weak phones; recovers smoothly)
const RENDER_DPR_TIERS = [2.0, 1.5, 1.25, 1.0, 0.85, 0.72, 0.6, 0.5];
function getNativeDpr() {
  return Math.min(window.devicePixelRatio || 1, 2);
}
function isCoarseMobileViewport() {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch {}
  return Math.min(window.innerWidth, window.innerHeight) <= 500;
}
function getAvailableDprTiers() {
  const cap = getNativeDpr();
  const minTier = isCoarseMobileViewport() ? 0.5 : 1.0;
  const tiers = RENDER_DPR_TIERS.filter((t) => t <= cap + 0.001 && t >= minTier - 0.001);
  if (tiers.length === 0 || Math.abs(tiers[0] - cap) > 0.05) {
    tiers.unshift(Number(cap.toFixed(2)));
  }
  return tiers;
}
let dprTierIndex = 0;
let effectiveDpr = getNativeDpr();
let emaFrameMs = 16.67;
let slowFrameStreak = 0;
let lastDprAdjustTs = 0;

function initAdaptiveDpr() {
  const tiers = getAvailableDprTiers();
  // On high-DPR phones, start at <=1.0x DPR so weak phones settle above 55 FPS immediately
  if (isCoarseMobileViewport() && tiers[0] > 1.0) {
    const idx = tiers.findIndex((t) => t <= 1.0);
    dprTierIndex = idx >= 0 ? idx : 0;
  } else {
    dprTierIndex = 0;
  }
  effectiveDpr = tiers[dprTierIndex];
}
initAdaptiveDpr();

function updateAdaptiveDpr(rawFrameMs, nowTs) {
  if (rawFrameMs <= 0 || rawFrameMs > 120) return;
  emaFrameMs = emaFrameMs * 0.84 + rawFrameMs * 0.16;
  if (rawFrameMs > 19.8) {
    slowFrameStreak += 1;
  } else if (rawFrameMs < 17.5) {
    slowFrameStreak = Math.max(0, slowFrameStreak - 1);
  }

  const tiers = getAvailableDprTiers();
  if (dprTierIndex >= tiers.length || effectiveDpr < tiers[tiers.length - 1] - 0.001) {
    dprTierIndex = Math.min(dprTierIndex, tiers.length - 1);
    effectiveDpr = tiers[dprTierIndex];
    lastDprAdjustTs = nowTs;
    resizeCanvas();
    return;
  }
  const elapsed = nowTs - lastDprAdjustTs;

  // Drop resolution quickly on slow frames so FPS stays above Maul's 55 avg / >=45 floor
  if ((emaFrameMs > 19.5 || slowFrameStreak >= 4) && dprTierIndex < tiers.length - 1 && elapsed >= 140) {
    const step = emaFrameMs > 23 ? 2 : 1;
    dprTierIndex = Math.min(tiers.length - 1, dprTierIndex + step);
    effectiveDpr = tiers[dprTierIndex];
    slowFrameStreak = 0;
    emaFrameMs = 16.67;
    lastDprAdjustTs = nowTs;
    resizeCanvas();
    return;
  }

  // Step back up gradually only with sustained 60 Hz headroom (~16.67ms/frame);
  // keep portrait runs at their settled tier mid-run to avoid resizeCanvas() stalls.
  if (!isPortraitViewport() && emaFrameMs <= 17.2 && slowFrameStreak === 0 && dprTierIndex > 0 && elapsed >= 5000) {
    dprTierIndex -= 1;
    effectiveDpr = tiers[dprTierIndex];
    lastDprAdjustTs = nowTs;
    resizeCanvas();
  }
}

sound.setMuted(!save.soundOn);

function updateMuteButton() {
  if (els.btnMute) {
    els.btnMute.textContent = save.soundOn ? 'Sound: ON' : 'Sound: OFF';
  }
}

function isPortraitViewport() {
  return window.innerHeight > window.innerWidth;
}

function isActiveRunMode(m) {
  return m === 'countdown' || m === 'playing' || m === 'caught_tackle' || m === 'delivery_handoff';
}

function syncPortraitGate() {
  const portrait = isPortraitViewport();
  if (!portrait) {
    portraitOverride = false;
    if (portraitPaused) {
      portraitPaused = false;
      els.rotateOverlay?.classList.add('hidden');
      lastFrameTs = 0;
      accumulator = 0;
      input.resetTransient();
    }
    return;
  }

  const shouldPause = isActiveRunMode(mode) && !portraitOverride;
  if (shouldPause !== portraitPaused) {
    portraitPaused = shouldPause;
    els.rotateOverlay?.classList.toggle('hidden', !portraitPaused);
    if (portraitPaused) {
      input.resetTransient();
    } else {
      lastFrameTs = 0;
      accumulator = 0;
      input.resetTransient();
    }
  }
}

function formatTime(sec) {
  return sec === null || sec === undefined ? '--' : `${sec.toFixed(1)}s`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function buildCitySkylineSvg(cityId) {
  const svg = svgEl('svg', {
    viewBox: '0 0 120 48',
    preserveAspectRatio: 'xMidYMax slice',
    class: 'city-skyline-svg',
    'aria-hidden': 'true',
    focusable: 'false'
  });

  const add = (tag, attrs) => svg.appendChild(svgEl(tag, attrs));
  const sil = '#151926';
  const far = 'rgba(21, 25, 38, 0.45)';

  // Warm horizon glow disc
  add('circle', { cx: 96, cy: 13, r: 7, fill: 'rgba(255, 247, 230, 0.42)' });

  if (cityId === 'sf') {
    // Far bay hills
    add('path', { d: 'M0 40 Q22 30 48 36 T120 34 L120 48 L0 48 Z', fill: far });
    // Transamerica Pyramid + downtown towers
    add('polygon', { points: '86,48 92,12 98,48', fill: sil });
    add('rect', { x: 100, y: 22, width: 9, height: 26, fill: sil });
    add('rect', { x: 111, y: 28, width: 9, height: 20, fill: sil });
    add('rect', { x: 74, y: 27, width: 9, height: 21, fill: sil });
    // Golden Gate Bridge
    add('rect', { x: 0, y: 36, width: 76, height: 3, fill: '#dc2626' });
    add('rect', { x: 16, y: 14, width: 4, height: 34, fill: '#dc2626' });
    add('rect', { x: 52, y: 14, width: 4, height: 34, fill: '#dc2626' });
    add('path', { d: 'M0 31 Q8 34 18 16 Q36 37 54 16 Q65 34 76 31', fill: 'none', stroke: '#ef4444', 'stroke-width': 1.8 });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  } else if (cityId === 'london') {
    add('path', { d: 'M0 39 L120 39 L120 48 L0 48 Z', fill: far });
    // London Eye
    add('circle', { cx: 22, cy: 27, r: 12, fill: 'none', stroke: sil, 'stroke-width': 2.2 });
    add('line', { x1: 14, y1: 42, x2: 22, y2: 27, stroke: sil, 'stroke-width': 1.8 });
    add('line', { x1: 30, y1: 42, x2: 22, y2: 27, stroke: sil, 'stroke-width': 1.8 });
    // Elizabeth Tower (Big Ben)
    add('rect', { x: 43, y: 17, width: 9, height: 31, fill: sil });
    add('polygon', { points: '42,17 47.5,7 53,17', fill: sil });
    add('circle', { cx: 47.5, cy: 22, r: 2.3, fill: '#fef08a' });
    // The Shard
    add('polygon', { points: '65,48 71,8 77,48', fill: sil });
    // Tower Bridge twin towers
    add('rect', { x: 88, y: 22, width: 6, height: 26, fill: sil });
    add('rect', { x: 105, y: 22, width: 6, height: 26, fill: sil });
    add('rect', { x: 88, y: 26, width: 23, height: 2.5, fill: sil });
    add('rect', { x: 82, y: 36, width: 38, height: 3, fill: sil });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  } else if (cityId === 'ny') {
    add('rect', { x: 4, y: 26, width: 14, height: 22, fill: far });
    add('rect', { x: 100, y: 24, width: 16, height: 24, fill: far });
    // One WTC
    add('polygon', { points: '16,48 19,14 27,14 30,48', fill: sil });
    add('line', { x1: 23, y1: 6, x2: 23, y2: 14, stroke: sil, 'stroke-width': 1.8 });
    // Empire State Building
    add('rect', { x: 50, y: 20, width: 16, height: 28, fill: sil });
    add('rect', { x: 53, y: 14, width: 10, height: 8, fill: sil });
    add('rect', { x: 56, y: 10, width: 4, height: 5, fill: sil });
    add('line', { x1: 58, y1: 4, x2: 58, y2: 10, stroke: sil, 'stroke-width': 1.8 });
    // Chrysler Building
    add('rect', { x: 80, y: 22, width: 11, height: 26, fill: sil });
    add('polygon', { points: '81,22 85.5,11 90,22', fill: sil });
    add('line', { x1: 85.5, y1: 7, x2: 85.5, y2: 11, stroke: sil, 'stroke-width': 1.6 });
    // Mid-rises
    add('rect', { x: 34, y: 29, width: 13, height: 19, fill: sil });
    add('rect', { x: 94, y: 28, width: 14, height: 20, fill: sil });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  } else if (cityId === 'austin') {
    add('path', { d: 'M0 40 Q30 33 60 38 T120 35 L120 48 L0 48 Z', fill: far });
    // Texas Capitol Dome
    add('rect', { x: 10, y: 31, width: 26, height: 17, fill: sil });
    add('path', { d: 'M16 31 Q23 15 30 31 Z', fill: sil });
    add('line', { x1: 23, y1: 14, x2: 23, y2: 19, stroke: sil, 'stroke-width': 1.6 });
    // Frost Bank Tower (faceted crown)
    add('rect', { x: 46, y: 18, width: 14, height: 30, fill: sil });
    add('polygon', { points: '46,18 53,8 60,18', fill: sil });
    // Independent "Jenga" Tower
    add('rect', { x: 69, y: 13, width: 11, height: 9, fill: sil });
    add('rect', { x: 72, y: 22, width: 11, height: 8, fill: sil });
    add('rect', { x: 68, y: 30, width: 12, height: 18, fill: sil });
    // Congress Bridge arches + bat silhouettes
    add('path', { d: 'M88 42 Q96 34 104 42 Q112 34 120 42 L120 48 L88 48 Z', fill: sil });
    add('path', { d: 'M90 19 Q93 16 96 19 Q99 16 102 19', fill: 'none', stroke: sil, 'stroke-width': 1.5 });
    add('path', { d: 'M103 14 Q105 12 107 14 Q109 12 111 14', fill: 'none', stroke: sil, 'stroke-width': 1.3 });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  } else if (cityId === 'dc') {
    add('rect', { x: 0, y: 38, width: 120, height: 10, fill: far });
    // Lincoln Memorial
    add('rect', { x: 8, y: 30, width: 26, height: 14, fill: sil });
    add('rect', { x: 6, y: 28, width: 30, height: 3, fill: sil });
    // Washington Monument obelisk
    add('polygon', { points: '52,48 54,10 56,6 58,10 60,48', fill: sil });
    // U.S. Capitol Dome
    add('rect', { x: 74, y: 30, width: 36, height: 16, fill: sil });
    add('rect', { x: 83, y: 24, width: 18, height: 7, fill: sil });
    add('path', { d: 'M84 24 Q92 10 100 24 Z', fill: sil });
    add('line', { x1: 92, y1: 11, x2: 92, y2: 15, stroke: sil, 'stroke-width': 1.6 });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  } else if (cityId === 'singapore') {
    add('rect', { x: 0, y: 38, width: 120, height: 10, fill: far });
    // Marina Bay Sands (3 towers + SkyPark)
    add('rect', { x: 16, y: 17, width: 8, height: 31, fill: sil });
    add('rect', { x: 28, y: 17, width: 8, height: 31, fill: sil });
    add('rect', { x: 40, y: 17, width: 8, height: 31, fill: sil });
    add('path', { d: 'M10 16 Q32 13 56 15 L52 19 L13 19 Z', fill: sil });
    // ArtScience lotus
    add('path', { d: 'M61 42 L65 30 L70 37 L74 28 L78 37 L83 30 L86 42 Z', fill: sil });
    // Supertrees
    add('path', { d: 'M96 44 L98 24 M91 26 Q98 20 105 26', fill: 'none', stroke: '#2dd4bf', 'stroke-width': 2.2 });
    add('path', { d: 'M110 44 L111 28 M106 30 Q111 25 116 30', fill: 'none', stroke: '#f472b6', 'stroke-width': 2 });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  } else {
    // Tokyo: Mt. Fuji + Tokyo Tower + Skytree + Shibuya skyline
    add('polygon', { points: '0,44 26,18 35,18 62,44', fill: far });
    add('polygon', { points: '22,22 26,18 35,18 39,22 33,21 30,23 27,21', fill: 'rgba(255, 250, 240, 0.72)' });
    // Tokyo Tower
    add('polygon', { points: '44,46 50,12 52,12 58,46 54,46 51,26 48,46', fill: '#ef4444' });
    add('line', { x1: 51, y1: 7, x2: 51, y2: 13, stroke: '#ef4444', 'stroke-width': 1.6 });
    // Shibuya blocks
    add('rect', { x: 66, y: 24, width: 13, height: 24, fill: sil });
    add('rect', { x: 82, y: 28, width: 12, height: 20, fill: sil });
    // Tokyo Skytree
    add('polygon', { points: '99,46 103,10 105,10 109,46', fill: sil });
    add('line', { x1: 104, y1: 4, x2: 104, y2: 10, stroke: sil, 'stroke-width': 1.6 });
    add('rect', { x: 0, y: 42, width: 120, height: 6, fill: sil });
  }

  return svg;
}

function renderCitySelector() {
  if (!els.citySelector) return;
  const focusedCityId =
    document.activeElement &&
    els.citySelector.contains(document.activeElement) &&
    document.activeElement.dataset?.cityId
      ? document.activeElement.dataset.cityId
      : null;
  let btnToFocus = null;
  els.citySelector.textContent = '';
  for (const city of CITIES) {
    const built = isCityBuilt(city.id);
    const completed = isCityCompleted(city.id, save);
    const stats = getCityStats(save, city.id);
    const isActive = city.id === activeCity.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'city-card';
    if (isActive) btn.classList.add('active');
    if (completed) btn.classList.add('completed');
    if (!built) btn.classList.add('coming-soon');
    btn.disabled = !built;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    btn.dataset.cityId = city.id;
    btn.dataset.built = built ? 'true' : 'false';
    btn.title = built ? `${city.name} — Best score: ${stats.bestScore}` : `${city.name} — Coming soon`;

    const skyWrap = document.createElement('span');
    skyWrap.className = `city-card-skyline city-sky-${city.id}`;
    skyWrap.appendChild(buildCitySkylineSvg(city.id));

    if (completed) {
      const badge = document.createElement('span');
      badge.className = 'city-card-badge';
      badge.textContent = '✓';
      skyWrap.appendChild(badge);
    } else if (!built) {
      const badge = document.createElement('span');
      badge.className = 'city-card-soon-tag';
      badge.textContent = 'SOON';
      skyWrap.appendChild(badge);
    }

    const meta = document.createElement('span');
    meta.className = 'city-card-meta';

    const nameEl = document.createElement('span');
    nameEl.className = 'city-card-name';
    nameEl.textContent = city.shortName || city.name;

    const scoreEl = document.createElement('span');
    scoreEl.className = 'city-card-score';
    scoreEl.textContent = built ? `Best ${stats.bestScore.toLocaleString()}` : 'Coming soon';

    meta.appendChild(nameEl);
    meta.appendChild(scoreEl);
    btn.appendChild(skyWrap);
    btn.appendChild(meta);

    if (built) {
      btn.addEventListener('click', () => {
        selectCity(city.id);
      });
    }
    els.citySelector.appendChild(btn);
    if (focusedCityId && city.id === focusedCityId && !btn.disabled) {
      btnToFocus = btn;
    }
  }
  if (btnToFocus) {
    btnToFocus.focus({ preventScroll: true });
  }
}

function syncCityCopy() {
  if (els.hudCity) els.hudCity.textContent = activeCity.hudLabel || activeCity.name.toUpperCase();
  if (els.cardHqChip) els.cardHqChip.textContent = activeCity.hqChip || activeCity.hqLabel || activeCity.name.toUpperCase();
  if (els.cardDurationChip) els.cardDurationChip.textContent = activeCity.durationChip || activeCity.durationLabel || '~75s SPRINT';
  if (els.deliveryMissionText) els.deliveryMissionText.textContent = activeCity.mission || activeCity.brief || '';
  if (els.pauseMissionText) els.pauseMissionText.textContent = activeCity.pauseMission || activeCity.mission || '';
}

function refreshCardStats() {
  save = loadSave();
  syncCityCopy();
  renderCitySelector();
  const stats = getCityStats(save, activeCity.id);
  els.cardBestScore.textContent = String(stats.bestScore);
  els.cardBestTime.textContent = formatTime(stats.bestTime);
}

let cityLoadFailed = false;

async function selectCity(cityId, { persist = true } = {}) {
  const target = getCityById(cityId);
  if (!target || !isCityBuilt(target.id)) return false;

  activeCity = target;
  cityLoadFailed = false;
  syncSpriteReadyFlags();
  if (persist) {
    save = setLastCityId(target.id);
  } else {
    save = loadSave();
  }
  refreshCardStats();

  const loadJob = (async () => {
    try {
      const [nextLevel] = await Promise.all([
        loadCityLevel(target),
        renderer.loadCityAssets(target)
      ]);
      if (activeCity.id !== target.id) return false;
      level = nextLevel;
      cityLoadFailed = false;
      if (els.btnStartRun && !startPending) {
        els.btnStartRun.textContent = 'Press Space / Tap to Start';
      }
      syncSpriteReadyFlags();
      if (mode === 'delivery_card' || mode === 'cinematic' || mode === 'result') {
        resetRunEntities();
      }
      return true;
    } catch {
      if (activeCity.id === target.id) {
        cityLoadFailed = true;
        if (els.btnStartRun) {
          els.btnStartRun.textContent = 'Could not load — tap or press Space to retry';
        }
      }
      return false;
    }
  })();

  cityLoadPromise = loadJob;
  const ok = await loadJob;
  if (cityLoadPromise === loadJob) cityLoadPromise = null;
  return ok;
}

function resizeCanvas() {
  const tiers = getAvailableDprTiers();
  const minTier = tiers[tiers.length - 1] ?? 1;
  const cap = getNativeDpr();
  if (dprTierIndex >= tiers.length || effectiveDpr < minTier - 0.001) {
    dprTierIndex = Math.min(dprTierIndex, tiers.length - 1);
    effectiveDpr = tiers[dprTierIndex] ?? cap;
  }
  const dpr = Math.max(minTier, Math.min(cap, effectiveDpr || cap));
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  const targetW = Math.max(1, Math.floor(viewW * dpr));
  const targetH = Math.max(1, Math.floor(viewH * dpr));
  if (els.canvas.width !== targetW || els.canvas.height !== targetH) {
    els.canvas.width = targetW;
    els.canvas.height = targetH;
    resultFramePainted = false;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  syncPortraitGate();
}

function showBanner(title, sub, duration = 1.9) {
  els.stageBannerTitle.textContent = title;
  els.stageBannerSub.textContent = sub;
  els.stageBanner.classList.remove('hidden');
  bannerTimer = duration;
}

function showGameplayHint(text, duration = 2.4) {
  if (!els.gameplayHint) return;
  els.gameplayHint.textContent = text;
  els.gameplayHint.classList.remove('hidden');
  hintTimer = duration;
}

function buildStageASnapshot(lvl) {
  if (!lvl || !Array.isArray(lvl.platforms)) return null;
  const segA = (lvl.meta?.segments || []).find((s) => s.id === 'A') || { x0: 0, x1: 7000 };
  const inA = (item) => (Array.isArray(item.tags) && item.tags.includes('A')) || (item.x >= segA.x0 - 500 && item.x < segA.x1);
  const roofs = lvl.platforms.filter((p) => p.type === 'roof' && inA(p)).sort((a, b) => a.x - b.x);
  const obstacles = lvl.platforms
    .filter((p) => p.isVaultObstacle && inA(p))
    .sort((a, b) => a.x - b.x)
    .map((p) => ({ id: p.id, type: p.type, x: p.x, y: p.y, w: p.w, h: p.h }));
  const bouncePads = (lvl.bouncePads || [])
    .filter((bp) => inA(bp))
    .sort((a, b) => a.x - b.x)
    .map((bp) => ({ id: bp.id, x: bp.x, y: bp.y, w: bp.w, h: bp.h, power: bp.power_px_s }));
  const ledges = (lvl.ledges || [])
    .filter((l) => inA(l))
    .sort((a, b) => a.x - b.x)
    .map((l) => {
      const isCatchLedge = /practice|catch_ledge/i.test(l.id || '');
      return {
        id: l.id,
        x: l.x,
        y: l.y,
        w: l.w,
        isPractice: /practice/i.test(l.id || ''),
        isCatchLedge
      };
    });
  const gaps = [];
  for (let i = 0; i < roofs.length - 1; i += 1) {
    const takeoffX = roofs[i].x + roofs[i].w;
    const landX = roofs[i + 1].x;
    const width = landX - takeoffX;
    if (width <= 0) continue;
    const hasBouncePad = bouncePads.some((bp) => bp.x + bp.w >= takeoffX - 80 && bp.x <= takeoffX + 40);
    const hasPracticeLedge = ledges.some((l) => l.isPractice && l.x >= takeoffX - 20 && l.x <= landX + 20);
    const hasCatchLedge = ledges.some((l) => l.isCatchLedge && l.x >= takeoffX - 20 && l.x <= landX + 20);
    gaps.push({
      fromId: roofs[i].id,
      toId: roofs[i + 1].id,
      takeoffX,
      landX,
      width,
      takeoffY: roofs[i].y,
      landY: roofs[i + 1].y,
      hasPracticeLedge,
      hasCatchLedge,
      hasBouncePad
    });
  }
  return { x0: segA.x0, x1: segA.x1, gaps, obstacles, bouncePads, ledges };
}

function findFirstWideGapTakeoffX(lvl) {
  if (!lvl || !Array.isArray(lvl.platforms)) return null;
  const roofs = lvl.platforms
    .filter((p) => p.type === 'roof' && p.x < 7500)
    .sort((a, b) => a.x - b.x);
  const pads = lvl.bouncePads || [];
  const ledges = lvl.ledges || [];
  let fallback = null;
  for (let i = 0; i < roofs.length - 1; i += 1) {
    const curEnd = roofs[i].x + roofs[i].w;
    const nextStart = roofs[i + 1].x;
    const gap = nextStart - curEnd;
    if (gap < 140) continue;
    const hasBouncePad = pads.some((bp) => bp.x + bp.w >= curEnd - 80 && bp.x <= curEnd + 40);
    if (hasBouncePad) continue;
    const hasCatchLedge = ledges.some(
      (l) => /practice|catch_ledge/i.test(l.id || '') && l.x >= curEnd - 20 && l.x <= nextStart + 20
    );
    if (hasCatchLedge) continue;
    if (fallback === null) fallback = curEnd;
    if (gap >= 170) return curEnd;
  }
  return fallback;
}

function cancelScoreCountUp() {
  if (scoreAnimRaf !== null) {
    cancelAnimationFrame(scoreAnimRaf);
    scoreAnimRaf = null;
  }
}

function animateWinScore(targetScore) {
  cancelScoreCountUp();
  const finalVal = Math.max(0, Math.round(targetScore));
  if (finalVal <= 0) {
    els.resScore.textContent = '0';
    return;
  }
  const durationMs = 850;
  const startTs = performance.now();
  let lastPaintTs = 0;
  els.resScore.textContent = '0';
  const tick = (now) => {
    const t = Math.min(1, (now - startTs) / durationMs);
    if (t >= 1 || now - lastPaintTs >= 50) {
      lastPaintTs = now;
      const eased = 1 - Math.pow(1 - t, 3);
      els.resScore.textContent = String(Math.round(finalVal * eased));
    }
    if (t < 1 && mode === 'result') {
      scoreAnimRaf = requestAnimationFrame(tick);
    } else {
      els.resScore.textContent = String(finalVal);
      scoreAnimRaf = null;
    }
  };
  scoreAnimRaf = requestAnimationFrame(tick);
}

const _lastHud = {
  segText: '',
  pctText: '',
  timeText: '',
  scoreText: '',
  bugWidth: '',
  bugState: '',
  critical: false
};

let resultFramePainted = false;

function setMode(next) {
  if (next !== 'result') {
    cancelScoreCountUp();
    resultFramePainted = false;
  }
  mode = next;
  els.cinematicUi.classList.toggle('hidden', next !== 'cinematic');
  els.deliveryCardUi.classList.toggle('hidden', next !== 'delivery_card');
  els.countdownUi.classList.toggle('hidden', next !== 'countdown');
  els.pauseUi.classList.toggle('hidden', next !== 'paused');
  els.resultUi.classList.toggle('hidden', next !== 'result');

  const inRun =
    next === 'playing' ||
    next === 'paused' ||
    next === 'countdown' ||
    next === 'caught_tackle' ||
    next === 'delivery_handoff';
  els.hud.classList.toggle('hidden', !inRun);
  els.touchControls.classList.toggle('hidden', next !== 'playing');

  if (next !== 'playing') {
    els.dangerVignette.classList.remove('critical');
    _lastHud.critical = false;
    els.gameplayHint?.classList.add('hidden');
    hintTimer = 0;
  }
  if (next === 'playing') {
    renderer.loadDeferredAssets()?.then(() => {
      syncSpriteReadyFlags();
    });
  }
  if (next === 'delivery_card') {
    refreshCardStats();
  }
  syncPortraitGate();
}

let lastHudSyncAt = -1;

function syncHud(force = false) {
  if (!level) return;
  const prox = bug.getProximityState();
  const isCritical = prox === 'critical';
  if (!force && lastHudSyncAt >= 0 && simTime - lastHudSyncAt < 0.1 && isCritical === _lastHud.critical) {
    return;
  }
  lastHudSyncAt = simTime;
  const seg = level.getSegmentAtX(otter.x);
  const pct = Math.round(level.getProgress(otter.x) * 100);
  const danger = bug.getDangerRatio();

  const segText = `${seg.id} • ${seg.name}`;
  if (segText !== _lastHud.segText) {
    _lastHud.segText = segText;
    els.hudSegment.textContent = segText;
  }
  const pctText = `${pct}%`;
  if (pctText !== _lastHud.pctText) {
    _lastHud.pctText = pctText;
    els.hudProgress.textContent = pctText;
  }
  const timeText = formatTime(runTime);
  if (timeText !== _lastHud.timeText) {
    _lastHud.timeText = timeText;
    els.hudTime.textContent = timeText;
  }
  const scoreText = String(computeCurrentScore(false));
  if (scoreText !== _lastHud.scoreText) {
    _lastHud.scoreText = scoreText;
    els.hudScore.textContent = scoreText;
  }
  const bugScale = Math.max(0, Math.min(1, Math.round(danger * 100) / 100));
  if (bugScale !== _lastHud.bugWidth) {
    _lastHud.bugWidth = bugScale;
    els.hudBugBar.style.transform = `scaleX(${bugScale})`;
  }
  const bugState = prox === 'critical' ? 'DANGER!' : prox === 'snapping' ? 'CLOSE' : 'BUG';
  if (bugState !== _lastHud.bugState) {
    _lastHud.bugState = bugState;
    els.hudBugState.textContent = bugState;
  }
  if (isCritical !== _lastHud.critical) {
    _lastHud.critical = isCritical;
    els.dangerVignette.classList.toggle('critical', isCritical);
  }
}

function resetRunEntities() {
  if (!level) return;
  level.resetDynamicState();
  otter.reset(level.spawn, level.getTargetSpeedAtX(level.spawn.x));
  bug.reset(level.spawn.x, level.spawn.feet_y);
  renderer.reset();
  simTime = 0;
  runTime = 0;
  lastHudSyncAt = -1;
  pickupScore = 0;
  parkourScore = 0;
  usedTestDeliveryHook = false;
  lastSegmentId = 'A';
  els.stageBanner.classList.add('hidden');
  bannerTimer = 0;
  els.gameplayHint?.classList.add('hidden');
  hintTimer = 0;
  firstWideGapTakeoffX = findFirstWideGapTakeoffX(level);
  stageASnapshot = buildStageASnapshot(level);
  stageAThirdObstacleX = stageASnapshot?.obstacles?.[2]?.x ?? 2900;
  input.resetTransient();
  syncHud();
}

let assetsReadyPromise = null;
let gateAssetsReady = false;
let allSpritesReady = false;
let assetsReady = false;

function syncSpriteReadyFlags() {
  assetsReady = gateAssetsReady;
  allSpritesReady = Boolean(
    gateAssetsReady &&
    renderer.deferredSpritesReady &&
    renderer.isCityAssetsReady(activeCity.id)
  );
}
let startPending = false;
let rooftopLoadProgress = 0;

function setRooftopLoadProgress(ratio) {
  rooftopLoadProgress = Math.max(rooftopLoadProgress, Math.min(1, ratio));
  if (els.rooftopLoadBar) {
    const pct = Math.max(6, Math.round(rooftopLoadProgress * 100));
    els.rooftopLoadBar.style.width = `${pct}%`;
  }
}

async function startRunWithCountdown(instant = false) {
  sound.unlock();
  if (startPending) return;
  if (!assetsReady) {
    if (!assetsReadyPromise) return;
    startPending = true;
    els.btnStartRun.textContent = 'Loading rooftops...';
    els.rooftopLoadWrap?.classList.remove('hidden');
    setRooftopLoadProgress(rooftopLoadProgress);
    await assetsReadyPromise;
    els.rooftopLoadWrap?.classList.add('hidden');
    els.btnStartRun.textContent = 'Press Space / Tap to Start';
    startPending = false;
  }
  if (cityLoadFailed || (!level && !cityLoadPromise)) {
    startPending = true;
    els.btnStartRun.textContent = `Loading ${activeCity.name}...`;
    const retried = await selectCity(activeCity.id, { persist: false });
    startPending = false;
    if (!retried) return;
  }
  if (cityLoadPromise) {
    startPending = true;
    try {
      while (cityLoadPromise) {
        const pendingJob = cityLoadPromise;
        els.btnStartRun.textContent = `Loading ${activeCity.name}...`;
        const ok = await pendingJob;
        if (cityLoadPromise && cityLoadPromise !== pendingJob) continue;
        if (!ok) return;
      }
    } catch {
      return;
    } finally {
      if (!cityLoadFailed) {
        els.btnStartRun.textContent = 'Press Space / Tap to Start';
      }
      startPending = false;
    }
  }
  if (!assetsReady || !level) return;
  if (mode !== 'delivery_card' && mode !== 'result' && mode !== 'paused') return;
  resetRunEntities();
  if (instant) {
    // Fast retry (< 1s) right into action
    countdownTimer = 0.65;
  } else {
    countdownTimer = 1.45;
  }
  setMode('countdown');
}

function computeScoreBreakdown(delivered = false) {
  const distScore = Math.floor(Math.max(0, (otter.x - level.spawn.x) * 0.04));
  const timeBonus = delivered
    ? Math.max(250, Math.floor(SCORING.timeBonusBase + (SCORING.targetClearSeconds - runTime) * 30))
    : 0;
  const noHit = delivered && otter.hitsTaken === 0 ? SCORING.noHitBonus : 0;
  const total = distScore + pickupScore + parkourScore + timeBonus + noHit;
  return { distScore, timeBonus, noHit, pickupScore, parkourScore, total };
}

function computeCurrentScore(delivered = false) {
  return computeScoreBreakdown(delivered).total;
}

function finishRun(delivered, reasonText, failKind = 'bug') {
  const breakdown = computeScoreBreakdown(delivered);
  const finalScore = breakdown.total;
  let isNewBest = false;
  if (!usedTestDeliveryHook) {
    const res = recordDeliveryResult({
      mapId: level.meta.name || activeCity.mapId,
      cityId: activeCity.id,
      score: finalScore,
      timeSec: runTime,
      delivered
    });
    save = res.save;
    isNewBest = res.isNewBest;
  }

  const isBugCatch = !delivered && failKind === 'bug';
  els.resultBadge.textContent = delivered
    ? 'MERGE COMPLETE • PR DELIVERED'
    : isBugCatch
      ? 'CAUGHT BY THE BUG'
      : 'OFF THE ROOFTOP';
  els.resultBadge.className = delivered ? 'pr-chip success-chip' : 'pr-chip danger-chip';
  if (els.resultBugBadge) {
    if (isBugCatch && !els.resultBugBadge.getAttribute('src') && els.resultBugBadge.dataset.src) {
      els.resultBugBadge.src = els.resultBugBadge.dataset.src;
    }
    els.resultBugBadge.classList.toggle('hidden', !isBugCatch);
  }
  els.resultTitle.textContent = delivered ? 'PR DELIVERED!' : 'PR DROPPED';
  els.resultSubtitle.textContent = reasonText;
  els.resultNewBest.classList.toggle('hidden', !delivered || !isNewBest);

  const cityStats = getCityStats(save, activeCity.id);
  els.resTime.textContent = formatTime(runTime);
  els.resBest.textContent = String(cityStats.bestScore);

  if (els.btnNextCity) {
    const nextCity = delivered ? getNextCity(activeCity.id) : null;
    const nextBuilt = Boolean(nextCity && isCityBuilt(nextCity.id));
    if (!delivered || !nextCity || !nextBuilt) {
      els.btnNextCity.classList.add('hidden');
      els.btnNextCity.disabled = true;
    } else {
      els.btnNextCity.classList.remove('hidden');
      els.btnNextCity.disabled = false;
      els.btnNextCity.textContent = `Next City: ${nextCity.name}`;
      els.btnNextCity.title = `Play ${nextCity.name}`;
    }
  }
  if (els.btnBackCard) {
    els.btnBackCard.textContent = delivered ? 'Mission Card' : 'Change City';
  }

  const progressPct = Math.round(level.getProgress(otter.x) * 100);
  const parts = [];
  if (delivered) {
    parts.push(`Distance +${breakdown.distScore}`);
    parts.push(`Time Bonus +${breakdown.timeBonus}`);
  } else {
    parts.push(`Delivery ${progressPct}%`);
    parts.push(`Distance +${breakdown.distScore}`);
  }
  parts.push(`Pickups +${breakdown.pickupScore}`);
  parts.push(`Parkour +${breakdown.parkourScore}`);
  if (breakdown.noHit > 0) {
    parts.push(`No-Hit +${breakdown.noHit}`);
  }
  els.resBreakdown.textContent = parts.join(' • ');

  if (!delivered) {
    els.resScore.textContent = String(finalScore);
    if (failKind !== 'bug') {
      sound.gameover();
      renderer.addShake(14);
    }
  }

  setMode('result');
  if (delivered) {
    animateWinScore(finalScore);
  }
}

function stepSimulation(dt) {
  if (mode === 'cinematic') {
    cinematic.update(dt);
    els.cinematicBadge.textContent = cinematic.getBadge();
    els.cinematicCaption.textContent = cinematic.getCaption();
    els.cinematicProgress.style.width = `${(cinematic.getProgress() * 100).toFixed(1)}%`;
    if (cinematic.finished) {
      renderer.releaseFilmGate();
      save = markCinematicSeen();
      setMode('delivery_card');
    }
    return;
  }

  if (mode === 'countdown') {
    countdownTimer -= dt;
    if (countdownTimer > 0.9) els.countdownText.textContent = '3';
    else if (countdownTimer > 0.45) els.countdownText.textContent = '2';
    else if (countdownTimer > 0.1) els.countdownText.textContent = '1';
    else els.countdownText.textContent = 'GO!';

    if (countdownTimer <= 0) {
      input.resetTransient();
      setMode('playing');
      const segA = level?.getSegmentAtX(level.spawn.x);
      showBanner('SEGMENT A', segA?.name || 'Rooftop Warm-Up', 1.4);
    }
    return;
  }

  if (mode === 'caught_tackle') {
    simTime += dt;
    tackleBeatTimer -= dt;
    renderer.updateEffects(dt);
    if (tackleBeatTimer <= 0) {
      finishRun(false, 'The software bug tackled the Devin otter! Instant retry ready.', 'bug');
    }
    return;
  }

  if (mode === 'delivery_handoff') {
    simTime += dt;
    handoffBeatTimer -= dt;
    renderer.updateEffects(dt);
    if (handoffBeatTimer <= 0) {
      finishRun(true, activeCity.deliveredText || 'PR merged before standup — the bug skidded out behind you!');
    }
    return;
  }

  if (mode !== 'playing' || !level) return;

  simTime += dt;
  runTime += dt;
  level.updateMovingPlatforms(simTime, otter.x);

  const seg = level.getSegmentAtX(otter.x);
  if (seg.id !== lastSegmentId) {
    lastSegmentId = seg.id;
    showBanner(`SEGMENT ${seg.id}`, seg.name, 1.7);
  }

  const segConf = SF_SEGMENTS.find((s) => s.id === seg.id) || SF_SEGMENTS[0];

  otter.update(dt, simTime, input, level, {
    onDust: (x, y) => renderer.spawnDust(x, y),
    onSpark: (x, y, col) => renderer.spawnSpark(x, y, col),
    onSteamBurst: (pad, isMega) => {
      const cx = pad.x + pad.w * 0.5;
      for (let i = 0; i < (isMega ? 5 : 3); i++) {
        renderer.spawnSpark(cx + (i - 1) * 10, pad.y - 6 - i * 8, '#f8fafc');
      }
      renderer.addShake(isMega ? 6 : 3);
    },
    onStumble: (x, y) => {
      const inOpeningGrace = runTime < BUG_CONFIG.openingGraceSec || otter.x < stageAThirdObstacleX;
      bug.onStumble(inOpeningGrace);
      renderer.addShake(10);
      renderer.spawnSpark(x, y, '#f43f5e', 12);
      renderer.spawnPopup('STUMBLE!', x, y - 24, '#fb7185');
    },
    onCleanMove: (label, kind, x, y) => {
      bug.onCleanMove(kind);
      const bonus = Math.min(SCORING.chainCap, otter.chainCount * SCORING.chainStepBonus);
      parkourScore += bonus;
      renderer.spawnPopup(`${label} +${bonus}`, x, y - 28, '#5eead4');
    },
    onPitFall: () => {
      finishRun(false, 'Devin tumbled off the rooftop! Retry and clear the gap.', 'fall');
    }
  });

  if (mode !== 'playing') return;

  // Pickup collection
  for (const c of level.pickups) {
    if (c.collected) continue;
    const dx = otter.x + otter.w * 0.5 - c.x;
    const dy = otter.y + otter.h * 0.5 - c.y;
    if (dx * dx + dy * dy <= 34 * 34) {
      c.collected = true;
      const pts = c.value || (c.type === 'risky' ? SCORING.fixupPoints : SCORING.commitPoints);
      pickupScore += pts;
      sound.collect();
      renderer.spawnSpark(c.x, c.y, c.type === 'risky' ? '#fbbf24' : '#2dd4bf', 8);
      renderer.spawnPopup(`+${pts}`, c.x, c.y - 16, c.type === 'risky' ? '#fbbf24' : '#5eead4');
    }
  }

  // Delivery zone trigger! Wait ~1s for Priya's handoff/cheer before showing win card.
  const dz = level.deliveryZone;
  if (
    dz &&
    otter.x + otter.w >= dz.x &&
    otter.x <= dz.x + dz.w &&
    otter.y + otter.h >= dz.y - 40
  ) {
    otter.state = 'delivered';
    otter.vx = 0;
    bug.skidding = true;
    handoffBeatTimer = 1.05;
    renderer.triggerEngineerCheer();
    sound.deliver();
    renderer.spawnSpark(dz.x + 120, dz.y, '#2dd4bf', 24);
    syncHud(true);
    setMode('delivery_handoff');
    return;
  }

  // Bug pursuit update
  const caught = bug.update(dt, otter, segConf.bugCreepMult, {
    runTime,
    minCatchX: stageAThirdObstacleX
  });
  if (caught) {
    otter.state = 'caught';
    bug.snapTimer = 0.65;
    tackleBeatTimer = 0.52;
    sound.gameover();
    renderer.addShake(14);
    renderer.spawnSpark(otter.x + 20, otter.y, '#f43f5e', 24);
    setMode('caught_tackle');
    return;
  }

  renderer.updateEffects(dt);

  if (
    !wideGapHintShown &&
    firstWideGapTakeoffX !== null &&
    otter.x >= firstWideGapTakeoffX - 360 &&
    otter.x <= firstWideGapTakeoffX - 20
  ) {
    wideGapHintShown = true;
    save = markJumpHintSeen();
    showGameplayHint('Hold to jump further', 2.4);
  }

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) els.stageBanner.classList.add('hidden');
  }

  if (hintTimer > 0) {
    hintTimer -= dt;
    if (hintTimer <= 0) els.gameplayHint?.classList.add('hidden');
  }

  // Update HUD
  syncHud();
}

function frame(ts) {
  if (tabHidden) {
    lastFrameTs = 0;
    window.requestAnimationFrame(frame);
    return;
  }
  const prevTs = lastFrameTs;
  if (!lastFrameTs) lastFrameTs = ts;
  const rawFrameMs = prevTs ? Math.max(0, ts - prevTs) : 16.67;
  const rawDt = Math.min(0.05, rawFrameMs / 1000) * SLOWMO_SCALE;
  lastFrameTs = ts;

  if (!portraitPaused) {
    accumulator += rawDt;
    while (accumulator >= FIXED_DT) {
      stepSimulation(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    if (mode === 'playing' || mode === 'cinematic' || mode === 'countdown') {
      updateAdaptiveDpr(rawFrameMs, ts);
    }
  }

  if (mode === 'cinematic') {
    cinematic.render(ctx, viewW, viewH);
  } else if (level && (mode !== 'result' || !resultFramePainted)) {
    renderer.render(ctx, viewW, viewH, level, otter, bug, simTime, debugMode);
    if (mode === 'result') resultFramePainted = true;
  }

  window.requestAnimationFrame(frame);
}

// Wire UI & Input callbacks
input.setCallbacks({
  onAnyGesture: () => sound.unlock(),
  isPlaying: () => mode === 'playing' && !portraitPaused && !tabHidden,
  onSkip: () => {
    if (mode === 'loading') {
      window.__EARLY_SKIP_REQUESTED__ = true;
      return true;
    }
    if (mode === 'cinematic') {
      cinematic.skip();
      renderer.releaseFilmGate();
      save = markCinematicSeen();
      input.resetTransient();
      setMode('delivery_card');
      startAssetsNow?.();
      return true;
    }
    return false;
  },
  onStartOrRetry: () => {
    const focused = document.activeElement;
    const isUnselectedCityCard =
      focused &&
      focused.tagName === 'BUTTON' &&
      !focused.disabled &&
      focused.classList.contains('city-card') &&
      !focused.classList.contains('active');
    const isNextCityBtn =
      focused &&
      focused.tagName === 'BUTTON' &&
      !focused.disabled &&
      focused.id === 'btn-next-city';
    if (isUnselectedCityCard || isNextCityBtn) {
      input.resetTransient();
      focused.click();
      return true;
    }
    if (mode === 'delivery_card') {
      input.resetTransient();
      startRunWithCountdown(false);
      return true;
    } else if (mode === 'result') {
      input.resetTransient();
      startRunWithCountdown(true);
      return true;
    }
    return false;
  },
  onPause: () => {
    if (mode === 'playing') setMode('paused');
    else if (mode === 'paused') setMode('playing');
  },
  onMute: () => {
    save = setSoundPreference(!save.soundOn);
    sound.setMuted(!save.soundOn);
    updateMuteButton();
  },
  onDebugToggle: () => {
    debugMode = !debugMode;
    resultFramePainted = false;
  }
});

els.btnSkipCinematic.addEventListener('click', () => {
  sound.unlock();
  cinematic.skip();
  renderer.releaseFilmGate();
  save = markCinematicSeen();
  setMode('delivery_card');
  startAssetsNow?.();
});

els.btnStartRun.addEventListener('click', () => startRunWithCountdown(false));
els.btnReplayIntro.addEventListener('click', () => {
  sound.unlock();
  cinematic.reset();
  setMode('cinematic');
  if (!cinematic.loaded) {
    cinematic.load().then(() => cinematic.allowStreamRemaining());
  } else {
    cinematic.allowStreamRemaining();
  }
});

els.btnPause.addEventListener('click', () => {
  if (mode === 'playing') setMode('paused');
  else if (mode === 'paused') setMode('playing');
});

els.btnMute.addEventListener('click', () => {
  sound.unlock();
  save = setSoundPreference(!save.soundOn);
  sound.setMuted(!save.soundOn);
  updateMuteButton();
});

els.btnResume.addEventListener('click', () => setMode('playing'));
els.btnRestartPause.addEventListener('click', () => startRunWithCountdown(true));
els.btnCardPause.addEventListener('click', () => {
  resetRunEntities();
  setMode('delivery_card');
});

els.btnRetry.addEventListener('click', () => startRunWithCountdown(true));
els.btnNextCity?.addEventListener('click', async () => {
  const nextCity = getNextCity(activeCity.id);
  if (!nextCity) return;
  const ok = await selectCity(nextCity.id);
  if (ok) startRunWithCountdown(false);
});
els.btnBackCard.addEventListener('click', () => {
  resetRunEntities();
  setMode('delivery_card');
});

els.btnContinuePortrait?.addEventListener('click', () => {
  sound.unlock();
  portraitOverride = true;
  syncPortraitGate();
});

function handleVisibilityOrPageHide() {
  tabHidden = Boolean(document.hidden);
  if (tabHidden) {
    input.resetTransient();
    sound.suspend();
    if (mode === 'playing' && !portraitPaused) {
      setMode('paused');
    }
  } else {
    lastFrameTs = 0;
    accumulator = 0;
    if (save.soundOn) sound.resume();
    syncPortraitGate();
  }
}

document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
window.addEventListener('pagehide', () => {
  tabHidden = true;
  input.resetTransient();
  sound.suspend();
  if (mode === 'playing' && !portraitPaused) {
    setMode('paused');
  }
});
window.addEventListener('pageshow', () => {
  tabHidden = Boolean(document.hidden);
  if (!tabHidden) {
    lastFrameTs = 0;
    accumulator = 0;
    if (save.soundOn) sound.resume();
    syncPortraitGate();
  }
});

window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => {
  window.setTimeout(resizeCanvas, 60);
});
try {
  window.screen?.orientation?.addEventListener?.('change', resizeCanvas);
} catch {}

// Expose minimal read-only state & test hooks for automated verification
window.__PARCEL_PROTOCOL__ = {
  getState: () => {
    const curSave = loadSave();
    const nativeDpr = getNativeDpr();
    return {
      mode,
      portraitPaused,
      tabHidden,
      effectiveDpr,
      renderScale: Number((effectiveDpr / Math.max(0.1, nativeDpr)).toFixed(2)),
      audioState: sound.ctx ? sound.ctx.state : 'uninitialized',
      assetsReady,
      gateAssetsReady,
      allSpritesReady,
      runTime,
      activeCityId: activeCity.id,
      activeMapId: level?.meta?.name || activeCity.mapId,
      lastCityId: curSave.lastCityId,
      cities: CITIES.map((c) => ({
        id: c.id,
        name: c.name,
        built: isCityBuilt(c.id),
        unlocked: isCityUnlocked(c.id, curSave, UNLOCK_ALL_CITIES),
        completed: isCityCompleted(c.id, curSave),
        bestScore: getCityStats(curSave, c.id).bestScore
      })),
      otterX: otter.x,
      otterY: otter.y,
      otterState: otter.state,
      bugGap: bug.gap,
      bugProximity: bug.getProximityState(),
      score: level ? computeCurrentScore(false) : 0,
      save: curSave,
      stageA: stageASnapshot
    };
  },
  selectCity: (cityId, opts) => selectCity(cityId, opts),
  triggerDeliveryForTest: () => {
    if (!level) return;
    usedTestDeliveryHook = true;
    otter.x = level.deliveryZone.x + 40;
    otter.y = level.deliveryZone.y;
  }
};

let startAssetsNow = null;
let gameBootStarted = false;

export async function bootGame({ cinematic: handedCinematic = null, panel1Promise = null } = {}) {
  if (gameBootStarted) return;
  gameBootStarted = true;
  if (handedCinematic) {
    cinematic = handedCinematic;
  }
  window.__GAME_BOOTED__ = true;
  resizeCanvas();
  updateMuteButton();
  refreshCardStats();

  // Start rendering loop immediately so the loading state & Skip are live from frame 1,
  // and honor any early Skip click/keypress that arrived before module JS booted.
  const skippedEarly = FORCE_SKIP_CINEMATIC || window.__EARLY_SKIP_REQUESTED__ || cinematic.finished;
  if (skippedEarly) {
    cinematic.skip();
    save = markCinematicSeen();
    setMode('delivery_card');
  } else {
    if (!handedCinematic) {
      cinematic.reset();
    }
    setMode('cinematic');
  }
  window.requestAnimationFrame(frame);

  // Load panel 1 first (unless skipped), then prioritize rooftops ahead of panels 2–7
  // so cinematic playback time is spent fetching the game and shrinking wait after Start.
  const panel1OrSkip = new Promise((resolve) => {
    startAssetsNow = resolve;
    if (skippedEarly || cinematic.panel1Ready) {
      resolve();
    } else if (panel1Promise) {
      panel1Promise.then(resolve, resolve);
    } else {
      cinematic.load().then(resolve, resolve);
    }
  });

  assetsReadyPromise = (async () => {
    await panel1OrSkip;
    setRooftopLoadProgress(0.08);
    const startupCity = activeCity;
    const watchingFilm = !skippedEarly && !cinematic.finished;
    if (watchingFilm) {
      renderer.setFilmGate({
        isActive: () => !cinematic.finished,
        waitForPanelIdle: () => cinematic.waitForPanelIdle(),
        maxInFlight: () => {
          const active = cinematic.getActivePanel();
          return active && active.index < 2 ? 2 : 1;
        }
      });
    } else {
      renderer.releaseFilmGate();
    }
    const bgPriority = watchingFilm ? 'low' : 'auto';
    let coreRatio = 0;
    let cityRatio = 0;
    const updateStartupProgress = () => setRooftopLoadProgress(0.14 + coreRatio * 0.44 + cityRatio * 0.38);
    const waitForCityDirArt = watchingFilm
      ? async () => {
          await cinematic.waitForAllPanelsOrSkip();
          return activeCity.id === startupCity.id;
        }
      : null;
    const [loadedLevel] = await Promise.all([
      loadCityLevel(startupCity, waitForCityDirArt),
      renderer.loadAssets((r) => { coreRatio = r; updateStartupProgress(); }, bgPriority),
      renderer.loadCityAssets(startupCity, bgPriority, (r) => { cityRatio = r; updateStartupProgress(); }, waitForCityDirArt)
    ]);
    if (activeCity.id === startupCity.id) {
      level = loadedLevel;
    }
    setRooftopLoadProgress(1);
    gateAssetsReady = true;
    syncSpriteReadyFlags();
    if (mode === 'cinematic' || mode === 'delivery_card') {
      resetRunEntities();
    }
    if (mode === 'cinematic' && !cinematic.finished) {
      cinematic.allowStreamRemaining();
    }
  })();

  if (window.__EARLY_START_REQUESTED__) {
    startRunWithCountdown(false);
  }

  await assetsReadyPromise;
}

if (!window.__STORY_BOOT_ACTIVE__) {
  bootGame().catch((err) => {
    console.error('Parcel Protocol failed to initialize:', err);
  });
}
