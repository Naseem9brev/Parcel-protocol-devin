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
  },
  {
    id: 'ny',
    mapId: 'ny-rooftop-sprint-v1',
    name: 'New York',
    shortName: 'NEW YORK',
    hudLabel: 'NEW YORK',
    hqChip: 'MIDTOWN HQ',
    durationChip: '75s SPRINT',
    mission: 'Climb water towers, ride moving fire escapes, and launch off subway steam vents across Manhattan!',
    hqLabel: 'MIDTOWN HQ',
    durationLabel: '75s SPRINT',
    brief: 'Climb water towers, ride moving fire escapes, and launch off subway steam vents across Manhattan!',
    pauseMission: 'Deliver the hotfix across Manhattan before the bug reaches Midtown HQ!',
    deliveredText: 'Maya merged the PR over Midtown — the bug missed the uptown express!',
    levelUrl: 'levels/ny_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/ny_rooftop_art_bindings_v1.json',
    unlockAfter: 'london',
    assets: {
      skylineFar: 'assets/cities/ny/nyc_skyline_far_wide.png',
      skylineMid: 'assets/cities/ny/nyc_skyline_mid.png',
      props: {
        roof_cap_left: 'assets/cities/ny/nyc_roof_cap_left.png',
        roof_cap_right: 'assets/cities/ny/nyc_roof_cap_right.png',
        roof_mid: 'assets/cities/ny/nyc_roof_mid.png',
        roof_mid_window: 'assets/cities/ny/nyc_roof_mid_window.png',
        roof_mid_poster: 'assets/cities/ny/nyc_roof_mid_poster.png',
        wall_fill: 'assets/cities/ny/nyc_wall_fill.png',
        steam_vent: 'assets/cities/ny/nyc_subway_steam_vent.png',
        steam_vent_burst: 'assets/cities/ny/nyc_subway_steam_vent_burst.png',
        mega_steam_vent: 'assets/cities/ny/nyc_subway_steam_vent_mega.png',
        mega_steam_vent_burst: 'assets/cities/ny/nyc_subway_steam_vent_mega_burst.png',
        moving_fire_escape: 'assets/cities/ny/nyc_fire_escape_platform.png',
        fire_escape: 'assets/cities/ny/nyc_fire_escape.png',
        roof_poster_panel: 'assets/cities/ny/nyc_roof_poster_panel.png',
        empire_state: 'assets/cities/ny/nyc_empire_state.png',
        chrysler_building: 'assets/cities/ny/nyc_chrysler_building.png',
        one_wtc: 'assets/cities/ny/nyc_one_wtc.png',
        brooklyn_bridge: 'assets/cities/ny/nyc_brooklyn_bridge.png',
        manhattan_block: 'assets/cities/ny/nyc_manhattan_block.png'
      }
    }
  },
  {
    id: 'austin',
    mapId: 'austin-rooftop-sprint-v1',
    name: 'Austin',
    shortName: 'AUSTIN',
    hudLabel: 'AUSTIN',
    hqChip: 'CONGRESS AVE HQ',
    durationChip: '73s SPRINT',
    mission: 'Bounce off food truck roofs, leap through live oak courtyards, and time the Congress Avenue bat swarm gates!',
    hqLabel: 'CONGRESS AVE HQ',
    durationLabel: '73s SPRINT',
    brief: 'Bounce off food truck roofs, leap through live oak courtyards, and time the Congress Avenue bat swarm gates!',
    pauseMission: 'Deliver the hotfix across Austin before the bug reaches Congress Ave HQ!',
    deliveredText: 'Devon merged the PR on Congress Ave — the bug got stuck in bat traffic!',
    levelUrl: 'levels/austin_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/austin_rooftop_art_bindings_v1.json',
    unlockAfter: 'ny',
    assets: {
      skylineFar: 'assets/cities/austin/skyline_far_wide_austin.png',
      skylineMid: 'assets/cities/austin/skyline_mid_austin.png',
      props: {
        roof_cap_left: 'assets/cities/austin/roof_cap_left_limestone.png',
        roof_cap_right: 'assets/cities/austin/roof_cap_right_limestone.png',
        roof_mid: 'assets/cities/austin/roof_mid_limestone.png',
        roof_mid_window: 'assets/cities/austin/roof_mid_window_limestone.png',
        roof_mid_poster: 'assets/cities/austin/roof_mid_poster_limestone.png',
        wall_fill: 'assets/cities/austin/wall_fill_limestone.png',
        food_truck_bounce: 'assets/cities/austin/food_truck_bounce.png',
        food_truck_squash: 'assets/cities/austin/food_truck_squash.png',
        mega_food_truck_bounce: 'assets/cities/austin/mega_food_truck_bounce.png',
        mega_food_truck_squash: 'assets/cities/austin/mega_food_truck_squash.png',
        bat_swarm_gate: 'assets/cities/austin/bat_swarm_gate.png',
        bat_swarm_gate_closed_b: 'assets/cities/austin/bat_swarm_gate_closed_b.png',
        bat_swarm_gate_open: 'assets/cities/austin/bat_swarm_gate_open.png',
        bat_swarm_gate_open_b: 'assets/cities/austin/bat_swarm_gate_open_b.png',
        bat_swarm_telegraph: 'assets/cities/austin/bat_swarm_telegraph.png',
        bat_swarm_telegraph_open: 'assets/cities/austin/bat_swarm_telegraph_open.png',
        bat_swarm_ambient: 'assets/cities/austin/bat_swarm_ambient.png',
        live_oak: 'assets/cities/austin/live_oak.png',
        frost_bank_tower: 'assets/cities/austin/frost_bank_tower.png',
        jenga_tower: 'assets/cities/austin/jenga_tower.png',
        texas_capitol_dome: 'assets/cities/austin/texas_capitol_dome.png',
        cactus_cluster: 'assets/cities/austin/cactus_cluster.png',
        solar_panel_array: 'assets/cities/austin/solar_panel_array.png',
        string_lights: 'assets/cities/austin/string_lights.png',
        pergola_vines: 'assets/cities/austin/pergola_vines.png',
        food_truck: 'assets/cities/austin/food_truck.png',
        billboard: 'assets/cities/austin/billboard_keep_it_weird.png'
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
