export const CITIES = [
  {
    id: 'sf',
    mapId: 'sf-rooftop-sprint-v1',
    name: 'San Francisco',
    shortName: 'SF',
    hudLabel: 'SAN FRANCISCO',
    hqChip: 'PR #402 • SAN FRANCISCO HQ',
    durationChip: '~75s ROOFTOP SPRINT',
    mission: "Deliver Priya's PR before standup",
    deliveredText: 'Priya merged the PR before standup — the bug skidded out behind you!',
    levelUrl: 'levels/sf_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/sf_rooftop_art_bindings_v1.json',
    unlockAfter: null,
    assets: {
      skylineFar: 'assets/props/skyline_far_wide.webp',
      skylineMid: 'assets/props/skyline_mid.webp',
      props: {}
    }
  },
  {
    id: 'london',
    mapId: 'london-rooftop-sprint-v1',
    name: 'London',
    shortName: 'London',
    hudLabel: 'LONDON',
    hqChip: 'PR #403 • LONDON OFFICE',
    durationChip: '~73s THAMES SPRINT',
    mission: "Deliver Oliver's PR before standup",
    deliveredText: 'Oliver merged the PR overlooking the Thames — the bug missed the bus!',
    levelUrl: 'levels/london_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/london_rooftop_art_bindings_v1.json',
    unlockAfter: 'sf',
    assets: {
      skylineFar: 'assets/cities/london/london_skyline_far.png',
      skylineMid: 'assets/cities/london/london_skyline_mid.png',
      props: {
        chimney_stack: 'assets/cities/london/chimney_stack.png',
        double_decker_bus_roof: 'assets/cities/london/double_decker_bus_roof.png',
        roof_cap_left: 'assets/cities/london/london_roof_cap_left.png',
        roof_cap_right: 'assets/cities/london/london_roof_cap_right.png',
        roof_mid: 'assets/cities/london/london_roof_mid.png',
        roof_mid_window: 'assets/cities/london/london_roof_mid_window.png',
        roof_mid_window_lit: 'assets/cities/london/london_roof_mid_window_lit.png',
        roof_mid_poster: 'assets/cities/london/london_roof_mid_poster.png',
        wall_fill: 'assets/cities/london/london_wall_fill.png'
      }
    }
  }
];

export function getCityById(cityId) {
  return CITIES.find((c) => c.id === cityId) || CITIES[0];
}

export function getNextCity(cityId) {
  const idx = CITIES.findIndex((c) => c.id === cityId);
  if (idx < 0 || idx >= CITIES.length - 1) return null;
  return CITIES[idx + 1];
}

export function isCityCompleted(cityId, save) {
  const city = getCityById(cityId);
  if (!city || !save?.completedMaps) return false;
  return Boolean(save.completedMaps[city.mapId] || save.completedMaps[city.id]);
}

export function isCityUnlocked(cityId, save, unlockAll = false) {
  if (unlockAll) return true;
  const city = getCityById(cityId);
  if (!city) return false;
  if (!city.unlockAfter) return true;
  return isCityCompleted(city.unlockAfter, save);
}
