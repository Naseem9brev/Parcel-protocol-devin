import { FIXED_DT, BUG_CONFIG, SCORING, SF_SEGMENTS } from './config.js';
import { CITIES, getCityById, getNextCity, isCityCompleted, isCityUnlocked } from './cities.js';
import {
  getCityStats,
  loadSave,
  markCinematicSeen,
  markJumpHintSeen,
  recordDeliveryResult,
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
  resultBugBadge: document.getElementById('result-bug-badge')
};

const ctx = els.canvas.getContext('2d');
const input = new InputController(els.canvas, els.touchAction);
const cinematic = new OpeningCinematic();
const otter = new OtterPlayer();
const bug = new BugChaser();
const renderer = new GameRenderer();

let level = null;
let save = loadSave();
let activeCity = getCityById(
  REQUESTED_CITY && isCityUnlocked(REQUESTED_CITY, save, UNLOCK_ALL_CITIES) ? REQUESTED_CITY : 'sf'
);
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
let lastFrameTs = 0;
let accumulator = 0;
let viewW = window.innerWidth;
let viewH = window.innerHeight;

sound.setMuted(!save.soundOn);

function updateMuteButton() {
  if (els.btnMute) {
    els.btnMute.textContent = save.soundOn ? 'Sound: ON' : 'Sound: OFF';
  }
}

let rotateHintShown = false;
let rotateHintTimer = null;
function maybeShowPortraitRotateHint() {
  if (rotateHintShown || !els.rotateHint) return;
  if (window.innerHeight > window.innerWidth) {
    rotateHintShown = true;
    els.rotateHint.classList.remove('hidden');
    clearTimeout(rotateHintTimer);
    rotateHintTimer = setTimeout(() => {
      els.rotateHint?.classList.add('hidden');
    }, 4500);
  }
}

function formatTime(sec) {
  return sec === null || sec === undefined ? '--' : `${sec.toFixed(1)}s`;
}

function renderCitySelector() {
  if (!els.citySelector) return;
  els.citySelector.textContent = '';
  for (const city of CITIES) {
    const unlocked = isCityUnlocked(city.id, save, UNLOCK_ALL_CITIES);
    const completed = isCityCompleted(city.id, save);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'city-pill';
    if (city.id === activeCity.id) btn.classList.add('active');
    if (completed) btn.classList.add('completed');
    if (!unlocked) btn.classList.add('locked');
    btn.disabled = !unlocked;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', city.id === activeCity.id ? 'true' : 'false');
    btn.dataset.cityId = city.id;
    const prefix = !unlocked ? '🔒 ' : completed ? '✓ ' : '';
    btn.textContent = `${prefix}${city.shortName}`;
    if (!unlocked && city.unlockAfter) {
      const prev = getCityById(city.unlockAfter);
      btn.title = `Deliver in ${prev.name} to unlock ${city.name}`;
    } else {
      btn.title = city.name;
    }
    btn.addEventListener('click', () => {
      selectCity(city.id);
    });
    els.citySelector.appendChild(btn);
  }
}

function syncCityCopy() {
  if (els.hudCity) els.hudCity.textContent = activeCity.hudLabel || activeCity.shortName || activeCity.name.toUpperCase();
  if (els.cardHqChip) els.cardHqChip.textContent = activeCity.hqChip || activeCity.hqLabel || '';
  if (els.cardDurationChip) els.cardDurationChip.textContent = activeCity.durationChip || activeCity.durationLabel || '';
  const missionText = activeCity.mission || activeCity.brief || '';
  if (els.deliveryMissionText) els.deliveryMissionText.textContent = missionText;
  if (els.pauseMissionText) els.pauseMissionText.textContent = activeCity.pauseMission || missionText;
}

function refreshCardStats() {
  save = loadSave();
  syncCityCopy();
  renderCitySelector();
  const stats = getCityStats(save, activeCity.id);
  els.cardBestScore.textContent = String(stats.bestScore);
  els.cardBestTime.textContent = formatTime(stats.bestTime);
}

async function selectCity(cityId, { force = false } = {}) {
  const target = getCityById(cityId);
  if (!target) return false;
  save = loadSave();
  if (!force && !isCityUnlocked(target.id, save, UNLOCK_ALL_CITIES)) return false;

  activeCity = target;
  refreshCardStats();

  const loadJob = (async () => {
    const nextLevel = await loadCityLevel(target);
    await renderer.loadCityAssets(target);
    if (activeCity.id !== target.id) return false;
    level = nextLevel;
    resetRunEntities();
    return true;
  })();

  cityLoadPromise = loadJob;
  const ok = await loadJob;
  if (cityLoadPromise === loadJob) cityLoadPromise = null;
  return ok;
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  els.canvas.width = Math.max(1, Math.floor(viewW * dpr));
  els.canvas.height = Math.max(1, Math.floor(viewH * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
  els.resScore.textContent = '0';
  const tick = (now) => {
    const t = Math.min(1, (now - startTs) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    els.resScore.textContent = String(Math.round(finalVal * eased));
    if (t < 1 && mode === 'result') {
      scoreAnimRaf = requestAnimationFrame(tick);
    } else {
      els.resScore.textContent = String(finalVal);
      scoreAnimRaf = null;
    }
  };
  scoreAnimRaf = requestAnimationFrame(tick);
}

function setMode(next) {
  if (next !== 'result') cancelScoreCountUp();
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
    els.gameplayHint?.classList.add('hidden');
    hintTimer = 0;
  }
  if (next === 'playing') {
    renderer.loadDeferredAssets();
    maybeShowPortraitRotateHint();
  }
  if (next === 'delivery_card') {
    refreshCardStats();
  }
}

function syncHud() {
  if (!level) return;
  const seg = level.getSegmentAtX(otter.x);
  const pct = Math.round(level.getProgress(otter.x) * 100);
  const danger = bug.getDangerRatio();
  const prox = bug.getProximityState();

  els.hudSegment.textContent = `${seg.id} • ${seg.name}`;
  els.hudProgress.textContent = `${pct}%`;
  els.hudTime.textContent = formatTime(runTime);
  els.hudScore.textContent = String(computeCurrentScore(false));
  els.hudBugBar.style.width = `${Math.round(danger * 100)}%`;
  els.hudBugState.textContent = prox === 'critical' ? 'DANGER!' : prox === 'snapping' ? 'CLOSE' : 'BUG';
  els.dangerVignette.classList.toggle('critical', prox === 'critical');
}

function resetRunEntities() {
  if (!level) return;
  level.resetDynamicState();
  otter.reset(level.spawn, level.getTargetSpeedAtX(level.spawn.x));
  bug.reset(level.spawn.x, level.spawn.feet_y);
  renderer.reset();
  simTime = 0;
  runTime = 0;
  pickupScore = 0;
  parkourScore = 0;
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
let assetsReady = false;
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
  if (cityLoadPromise) {
    startPending = true;
    els.btnStartRun.textContent = `Loading ${activeCity.name}...`;
    try {
      await cityLoadPromise;
    } catch {
      return;
    } finally {
      els.btnStartRun.textContent = 'Press Space / Tap to Start';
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

function computeCurrentScore(delivered = false) {
  const distScore = Math.floor(Math.max(0, (otter.x - level.spawn.x) * 0.04));
  let total = distScore + pickupScore + parkourScore;
  if (delivered) {
    const timeBonus = Math.max(250, Math.floor(SCORING.timeBonusBase + (SCORING.targetClearSeconds - runTime) * 30));
    const noHit = otter.hitsTaken === 0 ? SCORING.noHitBonus : 0;
    total += timeBonus + noHit;
  }
  return total;
}

function finishRun(delivered, reasonText, failKind = 'bug') {
  const finalScore = computeCurrentScore(delivered);
  const { save: updated, isNewBest } = recordDeliveryResult({
    mapId: level.meta.name || activeCity.mapId,
    cityId: activeCity.id,
    score: finalScore,
    timeSec: runTime,
    delivered
  });
  save = updated;

  const isBugCatch = !delivered && failKind === 'bug';
  els.resultBadge.textContent = delivered
    ? 'MERGE COMPLETE • PR DELIVERED'
    : isBugCatch
      ? 'CAUGHT BY THE BUG'
      : 'OFF THE ROOFTOP';
  els.resultBadge.className = delivered ? 'pr-chip success-chip' : 'pr-chip danger-chip';
  if (els.resultBugBadge) {
    els.resultBugBadge.classList.toggle('hidden', !isBugCatch);
  }
  els.resultTitle.textContent = delivered ? 'PR DELIVERED!' : 'PR DROPPED';
  els.resultSubtitle.textContent = reasonText;
  els.resultNewBest.classList.toggle('hidden', !isNewBest);

  const cityStats = getCityStats(save, activeCity.id);
  els.resTime.textContent = formatTime(runTime);
  els.resBest.textContent = String(cityStats.bestScore);

  if (els.btnNextCity) {
    const nextCity = getNextCity(activeCity.id);
    if (!nextCity) {
      els.btnNextCity.classList.add('hidden');
    } else {
      els.btnNextCity.classList.remove('hidden');
      const nextUnlocked = isCityUnlocked(nextCity.id, save, UNLOCK_ALL_CITIES);
      els.btnNextCity.disabled = !nextUnlocked;
      els.btnNextCity.textContent = nextUnlocked
        ? `Next City: ${nextCity.name}`
        : `${nextCity.name} (Deliver here to unlock)`;
      els.btnNextCity.title = nextUnlocked
        ? `Play ${nextCity.name}`
        : `Complete a delivery in ${activeCity.name} to unlock ${nextCity.name}`;
    }
  }

  const progressPct = Math.round(level.getProgress(otter.x) * 100);
  const timeBonus = delivered ? Math.max(0, Math.round((95 - runTime) * 20)) : 0;
  const noHitTxt = delivered && otter.hitsTaken === 0 ? ' • No-Hit +1000' : '';
  const leadTxt = delivered ? `Time Bonus +${timeBonus} • ` : `Delivery ${progressPct}% • `;
  els.resBreakdown.textContent = `${leadTxt}Pickups +${pickupScore} • Parkour +${parkourScore}${noHitTxt}`;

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
  level.updateMovingPlatforms(simTime);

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
    syncHud();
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
  if (!lastFrameTs) lastFrameTs = ts;
  const rawDt = Math.min(0.05, Math.max(0, (ts - lastFrameTs) / 1000)) * SLOWMO_SCALE;
  lastFrameTs = ts;

  accumulator += rawDt;
  while (accumulator >= FIXED_DT) {
    stepSimulation(FIXED_DT);
    accumulator -= FIXED_DT;
  }

  if (mode === 'cinematic') {
    cinematic.render(ctx, viewW, viewH);
  } else if (level) {
    renderer.render(ctx, viewW, viewH, level, otter, bug, simTime, debugMode);
  }

  window.requestAnimationFrame(frame);
}

// Wire UI & Input callbacks
input.setCallbacks({
  onAnyGesture: () => sound.unlock(),
  onSkip: () => {
    if (mode === 'cinematic') {
      cinematic.skip();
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
    if (
      focused &&
      focused.tagName === 'BUTTON' &&
      !focused.disabled &&
      (focused.classList.contains('city-pill') || focused.id === 'btn-next-city')
    ) {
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
  }
});

els.btnSkipCinematic.addEventListener('click', () => {
  sound.unlock();
  cinematic.skip();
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

window.addEventListener('resize', resizeCanvas);

// Expose minimal read-only state & test hooks for automated verification
window.__PARCEL_PROTOCOL__ = {
  getState: () => ({
    mode,
    assetsReady,
    runTime,
    activeCityId: activeCity.id,
    activeMapId: level?.meta?.name || activeCity.mapId,
    cities: CITIES.map((c) => ({
      id: c.id,
      name: c.name,
      unlocked: isCityUnlocked(c.id, loadSave(), UNLOCK_ALL_CITIES),
      completed: isCityCompleted(c.id, loadSave())
    })),
    otterX: otter.x,
    otterY: otter.y,
    otterState: otter.state,
    bugGap: bug.gap,
    bugProximity: bug.getProximityState(),
    score: level ? computeCurrentScore(false) : 0,
    save: loadSave(),
    stageA: stageASnapshot
  }),
  selectCity: (cityId, opts) => selectCity(cityId, opts),
  triggerDeliveryForTest: () => {
    if (!level) return;
    otter.x = level.deliveryZone.x + 40;
    otter.y = level.deliveryZone.y;
  }
};

let startAssetsNow = null;

async function init() {
  window.__GAME_BOOTED__ = true;
  resizeCanvas();
  updateMuteButton();
  refreshCardStats();

  // Start rendering loop immediately so the loading state & Skip are live from frame 1,
  // and honor any early Skip click/keypress that arrived before module JS booted.
  const skippedEarly = FORCE_SKIP_CINEMATIC || window.__EARLY_SKIP_REQUESTED__;
  if (skippedEarly) {
    cinematic.skip();
    save = markCinematicSeen();
    setMode('delivery_card');
  } else {
    cinematic.reset();
    setMode('cinematic');
  }
  window.requestAnimationFrame(frame);

  // Load panel 1 first (unless skipped), then prioritize rooftops ahead of panels 2–7
  // so cinematic playback time is spent fetching the game and shrinking wait after Start.
  const panel1OrSkip = new Promise((resolve) => {
    startAssetsNow = resolve;
    if (skippedEarly) {
      resolve();
    } else {
      cinematic.load().then(resolve, resolve);
    }
  });

  assetsReadyPromise = (async () => {
    await panel1OrSkip;
    setRooftopLoadProgress(0.08);
    level = await loadCityLevel(activeCity);
    setRooftopLoadProgress(0.14);
    await renderer.loadAssets((r) => setRooftopLoadProgress(0.14 + r * 0.78));
    await renderer.loadCityAssets(activeCity);
    setRooftopLoadProgress(1);
    assetsReady = true;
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

init().catch((err) => {
  console.error('Parcel Protocol failed to initialize:', err);
});
