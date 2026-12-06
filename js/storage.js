const STORAGE_KEY = 'parcel_protocol_save_v1';

const DEFAULT_SAVE = {
  bestScore: 0,
  bestTime: null,
  cinematicSeen: false,
  jumpHintSeen: false,
  soundOn: true,
  lastCityId: 'sf',
  completedMaps: {},
  cityStats: {}
};

let memoryFallback = { ...DEFAULT_SAVE, completedMaps: {}, cityStats: {} };

function sanitizeCityStats(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== 'object') continue;
    out[k] = {
      bestScore: Number.isFinite(v.bestScore) ? Math.max(0, Math.floor(v.bestScore)) : 0,
      bestTime: Number.isFinite(v.bestTime) && v.bestTime > 0 ? Number(Number(v.bestTime).toFixed(2)) : null
    };
  }
  return out;
}

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, completedMaps: {}, cityStats: {} };
    const parsed = JSON.parse(raw);
    const bestScore = Number.isFinite(parsed.bestScore) ? Math.max(0, Math.floor(parsed.bestScore)) : 0;
    const bestTime = Number.isFinite(parsed.bestTime) && parsed.bestTime > 0 ? Number(parsed.bestTime) : null;
    const isLegacyFormat = parsed.cityStats === undefined;
    const cityStats = sanitizeCityStats(parsed.cityStats);
    if (isLegacyFormat && (bestScore > 0 || bestTime !== null)) {
      cityStats.sf = {
        bestScore,
        bestTime: bestTime !== null ? Number(bestTime.toFixed(2)) : null
      };
    }
    const save = {
      bestScore,
      bestTime,
      cinematicSeen: Boolean(parsed.cinematicSeen),
      jumpHintSeen: Boolean(parsed.jumpHintSeen),
      soundOn: parsed.soundOn === undefined ? true : Boolean(parsed.soundOn),
      lastCityId: typeof parsed.lastCityId === 'string' && parsed.lastCityId.trim() ? parsed.lastCityId.trim() : 'sf',
      completedMaps: parsed.completedMaps && typeof parsed.completedMaps === 'object' ? { ...parsed.completedMaps } : {},
      cityStats
    };
    if (isLegacyFormat) {
      return writeSave(save);
    }
    return save;
  } catch {
    return {
      ...memoryFallback,
      completedMaps: { ...memoryFallback.completedMaps },
      cityStats: sanitizeCityStats(memoryFallback.cityStats)
    };
  }
}

export function writeSave(data) {
  const clean = {
    bestScore: Math.max(0, Math.floor(data.bestScore || 0)),
    bestTime: Number.isFinite(data.bestTime) && data.bestTime > 0 ? Number(Number(data.bestTime).toFixed(2)) : null,
    cinematicSeen: Boolean(data.cinematicSeen),
    jumpHintSeen: Boolean(data.jumpHintSeen),
    soundOn: data.soundOn === undefined ? true : Boolean(data.soundOn),
    lastCityId: typeof data.lastCityId === 'string' && data.lastCityId.trim() ? data.lastCityId.trim() : 'sf',
    completedMaps: data.completedMaps && typeof data.completedMaps === 'object' ? { ...data.completedMaps } : {},
    cityStats: sanitizeCityStats(data.cityStats)
  };
  memoryFallback = clean;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore privacy-mode or quota errors
  }
  return clean;
}

export function getCityStats(save, cityId) {
  const entry = save?.cityStats?.[cityId];
  if (entry) return entry;
  if (cityId === 'sf' && save?.cityStats === undefined && (save?.bestScore > 0 || save?.bestTime != null)) {
    return {
      bestScore: save.bestScore || 0,
      bestTime: save.bestTime ?? null
    };
  }
  return { bestScore: 0, bestTime: null };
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

export function setLastCityId(cityId) {
  const prev = loadSave();
  const nextId = typeof cityId === 'string' && cityId.trim() ? cityId.trim() : 'sf';
  return writeSave({ ...prev, lastCityId: nextId });
}

export function recordDeliveryResult({ mapId, cityId = 'sf', score, timeSec, delivered }) {
  const prev = loadSave();
  const prevCity = getCityStats(prev, cityId);
  const roundedScore = Math.max(0, Math.floor(score));

  let isNewBest = false;
  let nextCityBestScore = prevCity.bestScore;
  let nextCityBestTime = prevCity.bestTime;

  if (roundedScore > prevCity.bestScore) {
    nextCityBestScore = roundedScore;
    isNewBest = true;
  }

  const nextCompleted = { ...prev.completedMaps };
  if (delivered) {
    nextCompleted[mapId] = true;
    if (cityId) nextCompleted[cityId] = true;
    if (prevCity.bestTime === null || timeSec < prevCity.bestTime) {
      nextCityBestTime = Number(timeSec.toFixed(2));
    }
  }

  const nextCityStats = { ...prev.cityStats };
  nextCityStats[cityId] = {
    bestScore: nextCityBestScore,
    bestTime: nextCityBestTime
  };

  const nextBestScore = Math.max(prev.bestScore, roundedScore);
  const nextBestTime =
    delivered && (prev.bestTime === null || timeSec < prev.bestTime)
      ? Number(timeSec.toFixed(2))
      : prev.bestTime;

  const save = writeSave({
    ...prev,
    bestScore: nextBestScore,
    bestTime: nextBestTime,
    completedMaps: nextCompleted,
    cityStats: nextCityStats
  });

  return { save, isNewBest };
}
