import { FIXED_DT } from './config.js';
import { sound } from './audio.js';
import { OpeningCinematic } from './cinematic.js';

window.__STORY_BOOT_ACTIVE__ = true;

try {
  const rawSave = window.localStorage.getItem('parcel_protocol_save_v1');
  if (rawSave) {
    const parsedSave = JSON.parse(rawSave);
    if (parsedSave && parsedSave.soundOn === false) {
      sound.setMuted(true);
    }
  }
} catch {}

const GAME_MODULE_PRELOADS = [
  'js/game.js',
  'js/renderer.js',
  'js/levelLoader.js',
  'js/cities.js',
  'js/otter.js',
  'js/bug.js',
  'js/input.js',
  'js/storage.js'
];
let gamePreloadsInjected = false;

function preloadGameModules(lowPriority = false) {
  if (gamePreloadsInjected || typeof document === 'undefined' || !document.head) return;
  gamePreloadsInjected = true;
  for (const href of GAME_MODULE_PRELOADS) {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = href;
    if (lowPriority) link.fetchPriority = 'low';
    document.head.appendChild(link);
  }
}

const params = new URLSearchParams(window.location.search);
const FORCE_SKIP_CINEMATIC = params.get('skipCinematic') === '1';
const skippedEarly = FORCE_SKIP_CINEMATIC || window.__EARLY_SKIP_REQUESTED__;
// Kick off the game module fetch immediately when skipping the opening story
if (skippedEarly) preloadGameModules(false);
const earlyGameImport = skippedEarly ? import('./game.js') : null;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const badgeEl = document.getElementById('cinematic-panel-badge');
const captionEl = document.getElementById('cinematic-caption');
const progressEl = document.getElementById('cinematic-progress-bar');

const cinematic = new OpeningCinematic();

let viewW = window.innerWidth;
let viewH = window.innerHeight;
let rafId = null;
let lastTs = 0;
let accumulator = 0;
let handedOff = false;
let gameImportStarted = false;

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.max(1, Math.floor(viewW * dpr));
  canvas.height = Math.max(1, Math.floor(viewH * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function syncStoryUi() {
  if (badgeEl) badgeEl.textContent = cinematic.getBadge();
  if (captionEl) captionEl.textContent = cinematic.getCaption();
  if (progressEl) progressEl.style.width = `${(cinematic.getProgress() * 100).toFixed(1)}%`;
}

function unlockOnGesture() {
  sound.unlock();
}

function stopStoryLoop() {
  handedOff = true;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  window.removeEventListener('resize', resizeCanvas);
  window.removeEventListener('touchstart', unlockOnGesture);
  window.removeEventListener('pointerdown', unlockOnGesture);
  window.removeEventListener('keydown', unlockOnGesture);
  document.removeEventListener('visibilitychange', onStoryVisibilityChange);
  window.__ON_EARLY_SKIP__ = null;
}

function onStoryVisibilityChange() {
  if (document.hidden) {
    sound.suspend();
  } else {
    lastTs = 0;
    accumulator = 0;
    sound.resume();
  }
}

function loadFullGame(panel1Promise, lowPriority = false) {
  if (gameImportStarted) return;
  gameImportStarted = true;
  preloadGameModules(lowPriority);
  (earlyGameImport || import('./game.js'))
    .then((mod) => {
      stopStoryLoop();
      mod.bootGame({ cinematic, panel1Promise });
    })
    .catch((err) => {
      console.error('Parcel Protocol failed to load game module:', err);
    });
}

function storyFrame(ts) {
  if (handedOff) return;
  if (document.hidden) {
    lastTs = 0;
    rafId = window.requestAnimationFrame(storyFrame);
    return;
  }
  if (!lastTs) lastTs = ts;
  const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;

  if (!cinematic.finished) {
    accumulator += rawDt;
    while (accumulator >= FIXED_DT) {
      cinematic.update(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    syncStoryUi();
    cinematic.render(ctx, viewW, viewH);
  }

  rafId = window.requestAnimationFrame(storyFrame);
}

if (skippedEarly) {
  cinematic.skip();
  loadFullGame(Promise.resolve());
} else {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('touchstart', unlockOnGesture, { passive: true });
  window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
  window.addEventListener('keydown', unlockOnGesture, { passive: true });
  document.addEventListener('visibilitychange', onStoryVisibilityChange);
  cinematic.reset();
  cinematic.render(ctx, viewW, viewH);
  rafId = window.requestAnimationFrame(storyFrame);

  const panel1Promise = cinematic.load().then(
    () => {
      if (!handedOff && !cinematic.finished) {
        cinematic.update(0);
        syncStoryUi();
        cinematic.render(ctx, viewW, viewH);
      }
      loadFullGame(panel1Promise, true);
    },
    (err) => {
      console.error('Opening story failed to load:', err);
      loadFullGame(Promise.resolve());
    }
  );

  window.__ON_EARLY_SKIP__ = () => {
    cinematic.skip();
    loadFullGame(Promise.resolve());
  };
}
