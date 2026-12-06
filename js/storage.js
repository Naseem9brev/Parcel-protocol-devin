const STORAGE_KEY = 'parcel_protocol_save_v1';

const DEFAULT_SAVE = {
  bestScore: 0,
  bestTime: null,
  cinematicSeen: false,
  jumpHintSeen: false,
  soundOn: true,
  completedMaps: {}
};

let memoryFallback = { ...DEFAULT_SAVE, completedMaps: {} };

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, completedMaps: {} };
    const parsed = JSON.parse(raw);
    return {
      bestScore: Number.isFinite(parsed.bestScore) ? Math.max(0, Math.floor(parsed.bestScore)) : 0,
      bestTime: Number.isFinite(parsed.bestTime) && parsed.bestTime > 0 ? Number(parsed.bestTime) : null,
      cinematicSeen: Boolean(parsed.cinematicSeen),
      jumpHintSeen: Boolean(parsed.jumpHintSeen),
      soundOn: parsed.soundOn === undefined ? true : Boolean(parsed.soundOn),
      completedMaps: parsed.completedMaps && typeof parsed.completedMaps === 'object' ? { ...parsed.completedMaps } : {}
    };
  } catch {
    return { ...memoryFallback, completedMaps: { ...memoryFallback.completedMaps } };
  }
}

export function writeSave(data) {
  const clean = {
    bestScore: Math.max(0, Math.floor(data.bestScore || 0)),
    bestTime: Number.isFinite(data.bestTime) && data.bestTime > 0 ? Number(Number(data.bestTime).toFixed(2)) : null,
    cinematicSeen: Boolean(data.cinematicSeen),
    jumpHintSeen: Boolean(data.jumpHintSeen),
    soundOn: data.soundOn === undefined ? true : Boolean(data.soundOn),
    completedMaps: data.completedMaps && typeof data.completedMaps === 'object' ? { ...data.completedMaps } : {}
  };
  memoryFallback = clean;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore privacy-mode or quota errors
  }
  return clean;
}

export function markCinematicSeen() {
  const prev = loadSave();
  return writeSave({ ...prev, cinematicSeen: true });
}

export function markJumpHintSeen() {
  const prev = loadSave();
  return writeSave({ ...prev, jumpHintSeen: true });
}

export function setSoundPreference(soundOn) {
  const prev = loadSave();
  return writeSave({ ...prev, soundOn: Boolean(soundOn) });
}

export function recordDeliveryResult({ mapId, score, timeSec, delivered }) {
  const prev = loadSave();
  const prevBestScore = prev.bestScore;
  const prevBestTime = prev.bestTime;

  let isNewBest = false;
  let nextBestScore = prevBestScore;
  let nextBestTime = prevBestTime;
  const nextCompleted = { ...prev.completedMaps };

  if (Math.floor(score) > prevBestScore) {
    nextBestScore = Math.floor(score);
    isNewBest = true;
  }

  if (delivered) {
    nextCompleted[mapId] = true;
    if (prevBestTime === null || timeSec < prevBestTime) {
      nextBestTime = Number(timeSec.toFixed(2));
    }
  }

  const save = writeSave({
    ...prev,
    bestScore: nextBestScore,
    bestTime: nextBestTime,
    completedMaps: nextCompleted
  });

  return { save, isNewBest };
}
