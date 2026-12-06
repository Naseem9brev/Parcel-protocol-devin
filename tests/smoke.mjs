import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
