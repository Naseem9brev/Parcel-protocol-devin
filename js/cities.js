// Simple per-city release switch: set any city to `false` to show it as "Coming soon" in the picker
// without changing any other code.
export const CITY_OPEN_SWITCH = {
  sf: true,
  london: true,
  ny: true,
  austin: true,
  dc: true,
  singapore: true,
  tokyo: true
};

export const CITIES = [
  {
    id: 'sf',
    mapId: 'sf-rooftop-sprint-v1',
    name: 'San Francisco',
    shortName: 'SF',
    hudLabel: 'SAN FRANCISCO',
    recipient: 'Priya',
    hqChip: 'PR #402 • SAN FRANCISCO HQ',
    durationChip: '~75s ROOFTOP SPRINT',
    mission: "Deliver Priya's PR before standup",
    deliveredText: 'Priya merged the PR before standup — the bug skidded out behind you!',
    built: true,
    levelUrl: 'levels/sf_rooftop_greybox_v1.json',
    decalsUrl: 'levels/sf_rooftop_decals_v1.json',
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
    recipient: 'Oliver',
    hqChip: 'PR #403 • LONDON OFFICE',
    durationChip: '~73s THAMES SPRINT',
    mission: "Deliver Oliver's PR before standup",
    deliveredText: 'Oliver merged the PR overlooking the Thames — the bug missed the bus!',
    built: true,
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
    shortName: 'New York',
    hudLabel: 'NEW YORK',
    recipient: 'Maya',
    hqChip: 'PR #404 • MIDTOWN HQ',
    durationChip: '~75s MANHATTAN SPRINT',
    mission: "Deliver Maya's PR before standup",
    hqLabel: 'MIDTOWN HQ',
    durationLabel: '75s SPRINT',
    brief: 'Climb water towers, ride moving fire escapes, and launch off subway steam vents across Manhattan!',
    pauseMission: 'Deliver the hotfix across Manhattan before the bug reaches Midtown HQ!',
    deliveredText: 'Maya merged the PR over Midtown — the bug missed the uptown express!',
    built: true,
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
        moving_fire_escape_railing: 'assets/cities/ny/nyc_fire_escape_railing.png',
        fire_escape_tread: 'assets/cities/ny/nyc_fire_escape_tread.png',
        fire_escape: 'assets/cities/ny/nyc_fire_escape.png',
        harbor_haze_a: 'assets/cities/ny/nyc_harbor_haze_a.png',
        harbor_haze_b: 'assets/cities/ny/nyc_harbor_haze_b.png',
        start_banner: 'assets/cities/ny/nyc_start_banner.png',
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
    shortName: 'Austin',
    hudLabel: 'AUSTIN',
    recipient: 'Devon',
    hqChip: 'PR #405 • CONGRESS AVE HQ',
    durationChip: '~73s AUSTIN SPRINT',
    mission: "Deliver Devon's PR before standup",
    hqLabel: 'CONGRESS AVE HQ',
    durationLabel: '73s SPRINT',
    brief: 'Bounce off food truck roofs, leap through live oak courtyards, and time the Congress Avenue bat swarm gates!',
    pauseMission: 'Deliver the hotfix across Austin before the bug reaches Congress Ave HQ!',
    deliveredText: 'Devon merged the PR on Congress Ave — the bug got stuck in bat traffic!',
    built: true,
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
  },
  {
    id: 'dc',
    mapId: 'dc-rooftop-sprint-v1',
    name: 'Washington D.C.',
    shortName: 'D.C.',
    hudLabel: 'WASHINGTON D.C.',
    recipient: 'Elena',
    hqChip: 'PR #406 • CAPITOL HQ',
    durationChip: '~74s MALL SPRINT',
    mission: "Deliver Elena's PR before standup",
    hqLabel: 'CAPITOL HQ',
    durationLabel: '74s SPRINT',
    brief: 'Sprint across neoclassical marble colonnades and ride autumn tailwind gusts across wide National Mall gaps!',
    pauseMission: 'Deliver the hotfix across Washington D.C. before the bug reaches Capitol HQ!',
    deliveredText: 'Elena merged the PR on the Mall — the bug blew away in the autumn gust!',
    built: true,
    levelUrl: 'levels/dc_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/dc_rooftop_art_bindings_v1.json',
    unlockAfter: 'austin',
    assets: {
      skylineFar: 'assets/cities/dc/dc_skyline_far_wide.png',
      skylineMid: 'assets/cities/dc/dc_skyline_mid.png',
      props: {
        roof_cap_left: 'assets/cities/dc/dc_marble_roof_cap_left.png',
        roof_cap_right: 'assets/cities/dc/dc_marble_roof_cap_right.png',
        roof_mid: 'assets/cities/dc/dc_marble_roof_tile.png',
        roof_mid_window: 'assets/cities/dc/dc_marble_roof_tile_window.png',
        roof_mid_poster: 'assets/cities/dc/dc_marble_roof_tile_plain.png',
        wall_fill: 'assets/cities/dc/dc_marble_wall_fill.png',
        marble_column: 'assets/cities/dc/dc_marble_column.png',
        marble_column_tall: 'assets/cities/dc/dc_marble_column_tall.png',
        marble_step_bounce: 'assets/cities/dc/dc_marble_step_bounce.png',
        marble_step_bounce_squash: 'assets/cities/dc/dc_marble_step_bounce_squash.png',
        marble_step_mega_bounce: 'assets/cities/dc/dc_marble_step_mega_bounce.png',
        marble_step_mega_bounce_squash: 'assets/cities/dc/dc_marble_step_mega_bounce_squash.png',
        wind_gust_streak: 'assets/cities/dc/dc_wind_gust_streak.png',
        autumn_fog: 'assets/cities/dc/dc_autumn_fog_sprite.png',
        capitol_dome: 'assets/cities/dc/dc_capitol_dome_sprite.png',
        washington_monument: 'assets/cities/dc/dc_washington_monument_sprite.png',
        lincoln_memorial: 'assets/cities/dc/dc_lincoln_memorial_sprite.png',
        white_house: 'assets/cities/dc/dc_white_house_sprite.png',
        neoclassical_block: 'assets/cities/dc/dc_neoclassical_block_sprite.png',
        reflecting_pool: 'assets/cities/dc/dc_reflecting_pool_sprite.png',
        flag_pole: 'assets/cities/dc/dc_flag_pole.png',
        urn_planter: 'assets/cities/dc/dc_urn_planter.png',
        brick_chimney: 'assets/cities/dc/dc_brick_chimney.png',
        balustrade: 'assets/cities/dc/dc_balustrade_run.png'
      }
    }
  },
  {
    id: 'singapore',
    mapId: 'singapore-rooftop-sprint-v1',
    name: 'Singapore',
    shortName: 'Singapore',
    hudLabel: 'SINGAPORE',
    recipient: 'Wei',
    hqChip: 'PR #407 • MARINA BAY HQ',
    durationChip: '~73s BAY SPRINT',
    mission: "Deliver Wei's PR before standup",
    hqLabel: 'MARINA BAY HQ',
    durationLabel: '73s SPRINT',
    brief: 'Hop across Supertree canopy steps and ride moving MRT train roofs above Marina Bay!',
    pauseMission: 'Deliver the hotfix across Singapore before the bug reaches Marina Bay HQ!',
    deliveredText: 'Wei merged the PR at Marina Bay — the bug missed the MRT express!',
    built: true,
    levelUrl: 'levels/singapore_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/singapore_rooftop_art_bindings_v1.json',
    unlockAfter: 'dc',
    assets: {
      skylineFar: 'assets/cities/singapore/skyline_far_wide.png',
      skylineMid: 'assets/cities/singapore/skyline_mid.png',
      props: {
        mrt_train_roof: 'assets/cities/singapore/mrt_train_roof.png',
        mrt_signal: 'assets/cities/singapore/mrt_signal.png',
        planter_box: 'assets/cities/singapore/planter_box.png',
        solar_array: 'assets/cities/singapore/solar_panel_array.png',
        solar_panel_array: 'assets/cities/singapore/solar_panel_array.png',
        supertree_canopy: 'assets/cities/singapore/supertree_canopy.png',
        supertree_far: 'assets/cities/singapore/supertree_far.png',
        supertree_mid: 'assets/cities/singapore/supertree_mid.png',
        artscience_lotus: 'assets/cities/singapore/artscience_lotus.png',
        cloud_forest: 'assets/cities/singapore/cloud_forest.png',
        flower_dome: 'assets/cities/singapore/flower_dome.png',
        garden_bed: 'assets/cities/singapore/garden_bed.png',
        garden_bridge: 'assets/cities/singapore/garden_bridge.png',
        marina_bay_sands_skypark: 'assets/cities/singapore/marina_bay_sands_skypark.png',
        marina_bay_sands_tower: 'assets/cities/singapore/marina_bay_sands_tower.png',
        mrt_gate: 'assets/cities/singapore/mrt_gate.png',
        mrt_viaduct: 'assets/cities/singapore/mrt_viaduct.png'
      }
    }
  },
  {
    id: 'tokyo',
    mapId: 'tokyo-rooftop-sprint-v1',
    name: 'Tokyo',
    shortName: 'Tokyo',
    hudLabel: 'TOKYO',
    recipient: 'Kenji',
    hqChip: 'PR #408 • SHIBUYA HQ',
    durationChip: '~74s SHIBUYA SPRINT',
    mission: "Deliver Kenji's PR before standup",
    hqLabel: 'SHIBUYA HQ',
    durationLabel: '74s SPRINT',
    brief: 'Time blinking neon sign platforms and ride the full-speed Shinkansen bullet train roof across Tokyo!',
    pauseMission: 'Deliver the hotfix across Tokyo before the bug reaches Shibuya HQ!',
    deliveredText: 'Kenji merged the PR in Shibuya — the bug missed the Shinkansen!',
    built: true,
    levelUrl: 'levels/tokyo_rooftop_greybox_v1.json',
    bindingsUrl: 'levels/tokyo_rooftop_art_bindings_v1.json',
    unlockAfter: 'singapore',
    assets: {
      skylineFar: 'assets/cities/tokyo/tokyo_skyline_far.png',
      skylineMid: 'assets/cities/tokyo/tokyo_skyline_mid.png',
      props: {
        neon_sign_platform: 'assets/cities/tokyo/neon_sign_platform.png',
        neon_sign_platform_off: 'assets/cities/tokyo/neon_sign_platform_off.png',
        neon_sign_frame_cyan_on: 'assets/cities/tokyo/neon_sign_frame_cyan_on.png',
        neon_sign_frame_cyan_off: 'assets/cities/tokyo/neon_sign_frame_cyan_off.png',
        neon_sign_frame_magenta_on: 'assets/cities/tokyo/neon_sign_frame_magenta_on.png',
        neon_sign_frame_magenta_off: 'assets/cities/tokyo/neon_sign_frame_magenta_off.png',
        bullet_train_roof: 'assets/cities/tokyo/bullet_train_roof.png',
        bullet_train_speed_lines: 'assets/cities/tokyo/bullet_train_speed_lines.png',
        tokyo_tower: 'assets/cities/tokyo/tokyo_tower_lattice.png',
        neon_billboard: 'assets/cities/tokyo/neon_billboard_frame.png'
      }
    }
  }
];

export function getCityById(cityId) {
  return CITIES.find((c) => c.id === cityId) || CITIES[0];
}

export function getBuiltCities() {
  return CITIES.filter((c) => isCityBuilt(c.id));
}

export function isCityBuilt(cityId) {
  const city = CITIES.find((c) => c.id === cityId);
  return Boolean(city && city.built && city.levelUrl && CITY_OPEN_SWITCH[city.id] !== false);
}

export function isCityOpen(cityId) {
  return isCityBuilt(cityId);
}

export function getNextCity(cityId) {
  const idx = CITIES.findIndex((c) => c.id === cityId);
  if (idx < 0 || idx >= CITIES.length - 1) return null;
  for (let i = idx + 1; i < CITIES.length; i++) {
    if (isCityBuilt(CITIES[i].id)) return CITIES[i];
  }
  return null;
}

export function isCityCompleted(cityId, save) {
  const city = getCityById(cityId);
  if (!city || !save?.completedMaps) return false;
  return Boolean(save.completedMaps[city.mapId] || save.completedMaps[city.id]);
}

export function isCityUnlocked(cityId) {
  return isCityBuilt(cityId);
}
