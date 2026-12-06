import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CITIES, isCityUnlocked } from '../js/cities.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 1. Validate Builder Luke's San Francisco level JSON
const levelPath = path.join(ROOT, 'levels/sf_rooftop_greybox_v1.json');
const level = JSON.parse(fs.readFileSync(levelPath, 'utf8'));
assert.equal(level.meta.gravity_px_s2, 2400);
assert.equal(level.meta.jump.velocity_px_s, -980);
assert.equal(level.platforms.length, 46);
assert.equal(level.bounce_pads.length, 6);
assert.equal(level.ledges.length, 7);
assert.equal(level.swing_hooks.length, 2);
assert.equal(level.fast_drop_zones.length, 1);
assert.equal(level.moving_platforms.length, 1);
assert.ok(level.delivery_zone.x > 27000);

const bindingsPath = path.join(ROOT, 'levels/sf_rooftop_art_bindings_v1.json');
const bindings = JSON.parse(fs.readFileSync(bindingsPath, 'utf8'));
assert.equal(bindings.decals.chevron_stripes.length, 21);
assert.equal(bindings.decals.up_arrows.length, 5);

// 1b. Validate city registry, unlock progression, and all registered city maps
assert.equal(CITIES[0].id, 'sf');
assert.equal(CITIES[1].id, 'london');
assert.equal(isCityUnlocked('sf', { completedMaps: {} }), true);
assert.equal(isCityUnlocked('london', { completedMaps: {} }), false);
assert.equal(isCityUnlocked('london', { completedMaps: { 'sf-rooftop-sprint-v1': true } }), true);

for (const city of CITIES) {
  const lvlPath = path.join(ROOT, city.levelUrl);
  const bindPath = path.join(ROOT, city.bindingsUrl);
  assert.ok(fs.existsSync(lvlPath), `Missing level JSON for ${city.id}: ${lvlPath}`);
  assert.ok(fs.existsSync(bindPath), `Missing bindings JSON for ${city.id}: ${bindPath}`);
  const lvl = JSON.parse(fs.readFileSync(lvlPath, 'utf8'));
  assert.equal(lvl.meta.gravity_px_s2, 2400, `${city.id} gravity`);
  assert.equal(lvl.meta.jump.velocity_px_s, -980, `${city.id} jump velocity`);
  assert.ok(lvl.delivery_zone.x > 26000, `${city.id} delivery zone x`);
  for (const propUrl of Object.values(city.assets?.props || {})) {
    assert.ok(fs.existsSync(path.join(ROOT, propUrl)), `Missing prop asset for ${city.id}: ${propUrl}`);
  }
  if (city.assets?.skylineFar) {
    assert.ok(fs.existsSync(path.join(ROOT, city.assets.skylineFar)), `Missing far skyline for ${city.id}`);
  }
  if (city.assets?.skylineMid) {
    assert.ok(fs.existsSync(path.join(ROOT, city.assets.skylineMid)), `Missing mid skyline for ${city.id}`);
  }
}

const london = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/london_rooftop_greybox_v1.json'), 'utf8'));
assert.equal(london.moving_platforms.filter((m) => m.type === 'moving_bus_roof').length, 4);
assert.ok(london.platforms.some((p) => p.type === 'chimney_stack'));

assert.equal(CITIES[2].id, 'ny');
assert.equal(isCityUnlocked('ny', { completedMaps: { 'sf-rooftop-sprint-v1': true } }), false);
assert.equal(isCityUnlocked('ny', { completedMaps: { 'london-rooftop-sprint-v1': true } }), true);
const ny = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/ny_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(ny.bounce_pads.some((b) => b.style === 'steam_vent'));
assert.ok(ny.bounce_pads.some((b) => b.style === 'mega_steam_vent'));
assert.ok(ny.moving_platforms.some((m) => m.type === 'moving_fire_escape'));

assert.equal(CITIES[3].id, 'austin');
assert.equal(isCityUnlocked('austin', { completedMaps: { 'london-rooftop-sprint-v1': true } }), false);
assert.equal(isCityUnlocked('austin', { completedMaps: { 'ny-rooftop-sprint-v1': true } }), true);
const austin = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/austin_rooftop_greybox_v1.json'), 'utf8'));
assert.equal(austin.bat_swarm_gates.length, 3);
assert.ok(austin.bounce_pads.some((b) => b.style === 'food_truck'));

assert.equal(CITIES[4].id, 'dc');
assert.equal(isCityUnlocked('dc', { completedMaps: { 'ny-rooftop-sprint-v1': true } }), false);
assert.equal(isCityUnlocked('dc', { completedMaps: { 'austin-rooftop-sprint-v1': true } }), true);
const dc = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/dc_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(dc.wind_gust_zones.length >= 3);
assert.ok(dc.platforms.some((p) => p.type === 'marble_column'));

assert.equal(CITIES[5].id, 'singapore');
assert.equal(isCityUnlocked('singapore', { completedMaps: { 'austin-rooftop-sprint-v1': true } }), false);
assert.equal(isCityUnlocked('singapore', { completedMaps: { 'dc-rooftop-sprint-v1': true } }), true);
const sg = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/singapore_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(sg.moving_platforms.some((m) => m.type === 'mrt_train_roof'));

assert.equal(CITIES[6].id, 'tokyo');
assert.equal(isCityUnlocked('tokyo', { completedMaps: { 'dc-rooftop-sprint-v1': true } }), false);
assert.equal(isCityUnlocked('tokyo', { completedMaps: { 'singapore-rooftop-sprint-v1': true } }), true);
const tokyo = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/tokyo_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(tokyo.signature_mechanics.neon_signs.length >= 2);
assert.ok(tokyo.moving_platforms.some((m) => m.style === 'bullet_train'));

// 2. Validate Artist Dooku's 7-panel cinematic JSON + WebP files
const cineDir = path.join(ROOT, 'assets/cinematic');
const cine = JSON.parse(fs.readFileSync(path.join(cineDir, 'cinematic_panels.json'), 'utf8'));
assert.equal(cine.panels.length, 7, 'Must have 7 cinematic panels');
assert.equal(cine.panels[1].id, 'alt_birth', 'Panel 2 must be alt_birth');
assert.equal(cine.panels[2].id, 'panel2_first_fix', 'Panel 3 must be panel2_first_fix');
for (const p of cine.panels) {
  const webpFile = path.join(cineDir, p.image.replace(/^webp\//, ''));
  assert.ok(fs.existsSync(webpFile), `Missing cinematic panel WebP: ${webpFile}`);
}

// 3. Validate Artist Dooku's engineer recipient atlas
const engDir = path.join(ROOT, 'assets/engineer');
const engAtlas = JSON.parse(fs.readFileSync(path.join(engDir, 'engineer_atlas.json'), 'utf8'));
assert.equal(engAtlas.animations.idle.frames.length, 8);
assert.equal(engAtlas.animations.cheer.frames.length, 10);
assert.ok(fs.existsSync(path.join(engDir, engAtlas.image)), 'Missing engineer_atlas.png');

console.log('Parcel Protocol smoke checks passed (level JSON, 7-panel cinematic, engineer atlas).');
