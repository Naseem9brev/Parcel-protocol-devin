import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CITIES, getNextCity, isCityBuilt, isCityUnlocked } from '../js/cities.js';
import { LevelRuntime } from '../js/levelLoader.js';
import { OtterPlayer } from '../js/otter.js';
import { getCityStats, loadSave, recordDeliveryResult } from '../js/storage.js';
import { DRAWN_ART_MAP, PHONE_ART_MAP, resolveDrawnArt } from '../js/phone-art.js';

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
assert.equal(level.fast_drop_zones.length, 0);
assert.equal(level.moving_platforms.length, 1);
assert.equal(level.platforms.find((p) => p.id === 'B0_crate_1')?.x, 7160);
assert.equal(level.platforms.find((p) => p.id === 'B0_crate_2a')?.x, 7460);
assert.equal(level.platforms.find((p) => p.id === 'B0_crate_2b')?.x, 7460);
assert.ok(level.delivery_zone.x > 27000);

const bindingsPath = path.join(ROOT, 'levels/sf_rooftop_art_bindings_v1.json');
const bindings = JSON.parse(fs.readFileSync(bindingsPath, 'utf8'));
assert.equal(bindings.decals.chevron_stripes.length, 21);
assert.equal(bindings.decals.up_arrows.length, 5);

// 1b. Validate 7-city registry, open-from-first-play picker, next-city order, and all built city maps
assert.deepEqual(
  CITIES.map((c) => c.id),
  ['sf', 'london', 'ny', 'austin', 'dc', 'singapore', 'tokyo'],
  'Cities must follow Yoda unlock/progression order'
);
assert.equal(isCityUnlocked('unknown-city', { completedMaps: {} }), false);
assert.equal(getNextCity('sf')?.id, 'london');
assert.equal(getNextCity('london')?.id, isCityBuilt('ny') ? 'ny' : 'austin');
assert.equal(getNextCity('ny')?.id, 'austin');
assert.equal(getNextCity('austin')?.id, 'dc');
assert.equal(getNextCity('dc')?.id, 'singapore');
assert.equal(getNextCity('singapore')?.id, 'tokyo');
assert.equal(isCityBuilt('tokyo'), true, 'Tokyo must be open in the Tokyo release');
assert.equal(isCityBuilt('ny'), true, 'New York must be open in the New York release');
assert.equal(getNextCity('london')?.id, 'ny', 'London next city must advance to New York');
assert.equal(getNextCity('tokyo'), null);

// 1c. Verify every NYC art file in assets/cities/ny/*.png is wired in CITIES ny.assets
{
  const nyCity = CITIES.find((c) => c.id === 'ny');
  const wiredNyUrls = new Set(
    [nyCity.assets.skylineFar, nyCity.assets.skylineMid, ...Object.values(nyCity.assets.props)].filter(Boolean)
  );
  const nyPngFiles = fs
    .readdirSync(path.join(ROOT, 'assets/cities/ny'))
    .filter((f) => f.endsWith('.png'))
    .map((f) => `assets/cities/ny/${f}`);
  for (const relPath of nyPngFiles) {
    assert.ok(wiredNyUrls.has(relPath), `Unwired NYC art asset in js/cities.js: ${relPath}`);
  }
  assert.equal(nyPngFiles.length, 25, 'Expected all 25 NYC PNG art files to be wired');
}

for (const city of CITIES) {
  assert.ok(city.recipient, `Missing recipient for ${city.id}`);
  assert.ok(city.hqChip, `Missing hqChip for ${city.id}`);
  assert.ok(city.durationChip, `Missing durationChip for ${city.id}`);
  assert.ok(city.mission, `Missing mission for ${city.id}`);
  assert.equal(isCityUnlocked(city.id, { completedMaps: {} }), isCityBuilt(city.id));
  if (!isCityBuilt(city.id)) continue;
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

const ny = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/ny_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(ny.bounce_pads.some((b) => b.style === 'steam_vent'));
assert.ok(ny.bounce_pads.some((b) => b.style === 'mega_steam_vent'));
assert.ok(ny.moving_platforms.some((m) => m.type === 'moving_fire_escape'));

const austin = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/austin_rooftop_greybox_v1.json'), 'utf8'));
assert.equal(austin.bat_swarm_gates.length, 3);
assert.ok(austin.bounce_pads.some((b) => b.style === 'food_truck'));

const dc = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/dc_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(dc.wind_gust_zones.length >= 3);
assert.ok(dc.platforms.some((p) => p.type === 'marble_column'));

const sg = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/singapore_rooftop_greybox_v1.json'), 'utf8'));
assert.ok(sg.moving_platforms.some((m) => m.type === 'mrt_train_roof'));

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

// 4. Validate per-city best isolation (fresh player vs. one-time legacy save migration)
{
  const prevWindow = globalThis.window;
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear()
    }
  };
  try {
    // 4a. Fresh player: London + NY runs must not leak into San Francisco
    store.clear();
    const londonRun = recordDeliveryResult({
      mapId: 'london_rooftop_greybox_v1',
      cityId: 'london',
      score: 517,
      timeSec: 12.4,
      delivered: false
    });
    assert.equal(londonRun.isNewBest, true);
    assert.equal(getCityStats(londonRun.save, 'london').bestScore, 517);
    assert.equal(getCityStats(londonRun.save, 'sf').bestScore, 0);

    const nyRun = recordDeliveryResult({
      mapId: 'ny_rooftop_greybox_v1',
      cityId: 'ny',
      score: 106,
      timeSec: 5.1,
      delivered: false
    });
    assert.equal(nyRun.isNewBest, true);
    assert.equal(getCityStats(nyRun.save, 'ny').bestScore, 106);
    assert.equal(getCityStats(nyRun.save, 'london').bestScore, 517);
    assert.equal(getCityStats(nyRun.save, 'sf').bestScore, 0, 'Fresh player SF best must stay 0');

    const firstSfRun = recordDeliveryResult({
      mapId: 'sf_rooftop_greybox_v1',
      cityId: 'sf',
      score: 200,
      timeSec: 8.0,
      delivered: false
    });
    assert.equal(firstSfRun.isNewBest, true, 'First SF run under London best must still be NEW BEST');
    assert.equal(getCityStats(firstSfRun.save, 'sf').bestScore, 200);

    // 4b. Legacy pre-picker save (no cityStats key): migrates once into SF, never re-runs
    store.clear();
    store.set(
      'parcel_protocol_save_v1',
      JSON.stringify({
        bestScore: 4200,
        bestTime: 48.2,
        cinematicSeen: true,
        jumpHintSeen: true,
        soundOn: true,
        completedMaps: { sf_rooftop_greybox_v1: true }
      })
    );
    const migrated = loadSave();
    assert.deepEqual(getCityStats(migrated, 'sf'), { bestScore: 4200, bestTime: 48.2 });
    assert.deepEqual(getCityStats(migrated, 'london'), { bestScore: 0, bestTime: null });
    const persistedAfterMigrate = JSON.parse(store.get('parcel_protocol_save_v1'));
    assert.deepEqual(persistedAfterMigrate.cityStats.sf, { bestScore: 4200, bestTime: 48.2 });

    const legacyLondon = recordDeliveryResult({
      mapId: 'london_rooftop_greybox_v1',
      cityId: 'london',
      score: 517,
      timeSec: 11.0,
      delivered: false
    });
    assert.equal(legacyLondon.isNewBest, true);
    assert.equal(getCityStats(legacyLondon.save, 'sf').bestScore, 4200);
    assert.equal(getCityStats(legacyLondon.save, 'london').bestScore, 517);

    const legacySfLower = recordDeliveryResult({
      mapId: 'sf_rooftop_greybox_v1',
      cityId: 'sf',
      score: 3000,
      timeSec: 50.0,
      delivered: false
    });
    assert.equal(legacySfLower.isNewBest, false);
    assert.equal(getCityStats(legacySfLower.save, 'sf').bestScore, 4200);

    const legacySfHigher = recordDeliveryResult({
      mapId: 'sf_rooftop_greybox_v1',
      cityId: 'sf',
      score: 5000,
      timeSec: 44.5,
      delivered: true
    });
    assert.equal(legacySfHigher.isNewBest, true);
    assert.deepEqual(getCityStats(legacySfHigher.save, 'sf'), { bestScore: 5000, bestTime: 44.5 });
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
}

// 5. Validate fast-drop is disabled over deadly gaps (SF C1_fast_drop & Austin C2_fast_drop)
{
  const simGapDoubleTap = (levelJson, takeoffX, secondTapOffsetsPx) => {
    for (const offsetPx of secondTapOffsetsPx) {
      const lvl = new LevelRuntime(structuredClone(levelJson), {});
      const otter = new OtterPlayer();
      const c1 = lvl.platforms.find((p) => p.id === 'C1');
      const c2 = lvl.platforms.find((p) => p.id === 'C2');
      otter.reset({ x: takeoffX - 180, feet_y: c1.y }, 400);
      let jumped = false;
      let tappedSecond = false;
      let jumpX = 0;
      let fell = false;
      let fastDropBonus = false;
      let enteredFastDrop = false;
      let simTime = 0;
      const dt = 1 / 60;

      for (let i = 0; i < 240; i++) {
        simTime += dt;
        let actionPending = false;
        if (!jumped && otter.x >= takeoffX) {
          actionPending = true;
          jumped = true;
          jumpX = otter.x;
        } else if (jumped && !tappedSecond && otter.x >= jumpX + offsetPx) {
          actionPending = true;
          tappedSecond = true;
        }
        const input = {
          actionHeld: false,
          dropHeld: false,
          consumeActionPress: () => {
            const p = actionPending;
            actionPending = false;
            return p;
          },
          consumeDropPress: () => false
        };
        otter.update(dt, simTime, input, lvl, {
          onPitFall: () => {
            fell = true;
          },
          onCleanMove: (label) => {
            if (label === 'FAST DROP!') fastDropBonus = true;
          }
        });
        if (otter.state === 'fast_drop') enteredFastDrop = true;
        if (fell || (otter.onGround && otter.x >= c2.x)) break;
      }

      assert.equal(fell, false, `Otter must not fall on second tap +${offsetPx}px`);
      assert.equal(enteredFastDrop, false, `Fast drop must stay disabled over gap (+${offsetPx}px)`);
      assert.equal(fastDropBonus, false, `FAST DROP! bonus must not fire over gap (+${offsetPx}px)`);
      assert.ok(otter.x >= c2.x && otter.onGround, `Otter must land on C2 (+${offsetPx}px, ended at ${otter.x})`);
    }
  };

  // 5a. SF has no fast-drop zone; holding Down up to the C1 edge and jumping must clear cleanly with no fast-drop text
  {
    const lvl = new LevelRuntime(structuredClone(level), {});
    const otter = new OtterPlayer();
    const c1 = lvl.platforms.find((p) => p.id === 'C1');
    const c2 = lvl.platforms.find((p) => p.id === 'C2');
    otter.reset({ x: 17680, feet_y: c1.y }, 400);
    let jumped = false;
    let fell = false;
    let enteredFastDrop = false;
    let fastDropBonus = false;
    let simTime = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 240; i++) {
      simTime += dt;
      let actionPending = false;
      if (!jumped && otter.x >= 17860) {
        actionPending = true;
        jumped = true;
      }
      const input = {
        actionHeld: false,
        dropHeld: true,
        consumeActionPress: () => {
          const p = actionPending;
          actionPending = false;
          return p;
        },
        consumeDropPress: () => false
      };
      otter.update(dt, simTime, input, lvl, {
        onPitFall: () => { fell = true; },
        onCleanMove: (label) => { if (label === 'FAST DROP!') fastDropBonus = true; }
      });
      if (otter.state === 'fast_drop') enteredFastDrop = true;
      if (fell || (otter.onGround && otter.x >= c2.x)) break;
    }
    assert.equal(fell, false, 'Holding Down up to SF edge and jumping must not fall');
    assert.equal(enteredFastDrop, false, 'Holding Down into SF jump over open air must not fast-drop');
    assert.equal(fastDropBonus, false, 'SF must never show FAST DROP! text');
    assert.ok(otter.x >= c2.x && otter.onGround, `SF Down-hold jump must land on C2 (ended at ${otter.x})`);
  }

  // 5b. Austin C2_mega_truck: jump before pad, then tap in drop zone -> lands on truck and bounces to C2
  for (const [dist, tapBeforeEnd, requireFastDrop] of [
    [130, 40, false],
    [160, 40, false],
    [200, 85, true]
  ]) {
    const lvl = new LevelRuntime(structuredClone(austin), {});
    const otter = new OtterPlayer();
    const c1 = lvl.platforms.find((p) => p.id === 'C1');
    const c2 = lvl.platforms.find((p) => p.id === 'C2');
    const pad = lvl.bouncePads.find((b) => b.id === 'C2_mega_truck');
    otter.reset({ x: pad.x - 320, feet_y: c1.y }, 400);
    let jumped = false;
    let tappedDrop = false;
    let enteredFastDrop = false;
    let bounced = false;
    let fell = false;
    let simTime = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 300; i++) {
      simTime += dt;
      let actionPending = false;
      if (!jumped && otter.x >= pad.x - dist) {
        actionPending = true;
        jumped = true;
      } else if (jumped && !tappedDrop && otter.x >= c1.x + c1.w - tapBeforeEnd) {
        actionPending = true;
        tappedDrop = true;
      }
      const input = {
        actionHeld: false,
        dropHeld: false,
        consumeActionPress: () => { const p = actionPending; actionPending = false; return p; },
        consumeDropPress: () => false
      };
      otter.update(dt, simTime, input, lvl, {
        onPitFall: () => { fell = true; },
        onCleanMove: (label) => { if (label === 'BOUNCE!') bounced = true; }
      });
      if (otter.state === 'fast_drop') enteredFastDrop = true;
      if (fell || (otter.onGround && otter.x >= c2.x)) break;
    }
    assert.equal(fell, false, `Austin fast-drop onto truck pad must not fall (dist=${dist})`);
    if (requireFastDrop) {
      assert.equal(enteredFastDrop, true, 'Austin fast-drop over truck pad must trigger when still airborne');
    }
    assert.equal(bounced, true, `Austin fast-drop must hit truck pad and bounce (dist=${dist})`);
    assert.ok(otter.x >= c2.x && otter.onGround, `Austin fast-drop bounce must land on C2 (dist=${dist}, ended at ${otter.x})`);
  }

  // 5c. Austin C2_mega_truck: tap during first 100ms of truck bounce keeps full bounce and lands on C2
  for (const tapDelayMs of [20, 50, 80, 100]) {
    const lvl = new LevelRuntime(structuredClone(austin), {});
    const otter = new OtterPlayer();
    const c1 = lvl.platforms.find((p) => p.id === 'C1');
    const c2 = lvl.platforms.find((p) => p.id === 'C2');
    const pad = lvl.bouncePads.find((b) => b.id === 'C2_mega_truck');
    otter.reset({ x: pad.x - 200, feet_y: c1.y }, 400);
    let bounceTime = null;
    let tappedAfter = false;
    let fell = false;
    let simTime = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 300; i++) {
      simTime += dt;
      let actionPending = false;
      if (bounceTime !== null && !tappedAfter && (simTime - bounceTime) * 1000 >= tapDelayMs) {
        actionPending = true;
        tappedAfter = true;
      }
      const input = {
        actionHeld: false,
        dropHeld: false,
        consumeActionPress: () => { const p = actionPending; actionPending = false; return p; },
        consumeDropPress: () => false
      };
      otter.update(dt, simTime, input, lvl, {
        onPitFall: () => { fell = true; },
        onCleanMove: (label) => { if (label === 'BOUNCE!' && bounceTime === null) bounceTime = simTime; }
      });
      if (fell || (otter.onGround && otter.x >= c2.x)) break;
    }
    assert.notEqual(bounceTime, null, `Austin truck bounce must trigger (${tapDelayMs}ms)`);
    assert.equal(fell, false, `Tap ${tapDelayMs}ms into Austin truck bounce must keep full bounce`);
    assert.ok(otter.x >= c2.x && otter.onGround, `Tap ${tapDelayMs}ms into Austin truck bounce must land on C2 (ended at ${otter.x})`);
  }

  // 5d. Austin C2_mega_truck: jump 70..130px before pad with no second press lands on pad and bounces to C2
  for (const distBeforePad of [70, 85, 100, 115, 130]) {
    const lvl = new LevelRuntime(structuredClone(austin), {});
    const otter = new OtterPlayer();
    const c1 = lvl.platforms.find((p) => p.id === 'C1');
    const c2 = lvl.platforms.find((p) => p.id === 'C2');
    const pad = lvl.bouncePads.find((b) => b.id === 'C2_mega_truck');
    const takeoffX = pad.x - distBeforePad;
    otter.reset({ x: takeoffX - 200, feet_y: c1.y }, 400);
    let jumped = false;
    let bounced = false;
    let fell = false;
    let simTime = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 300; i++) {
      simTime += dt;
      let actionPending = false;
      if (!jumped && otter.x >= takeoffX) {
        actionPending = true;
        jumped = true;
      }
      const input = {
        actionHeld: false,
        dropHeld: false,
        consumeActionPress: () => { const p = actionPending; actionPending = false; return p; },
        consumeDropPress: () => false
      };
      otter.update(dt, simTime, input, lvl, {
        onPitFall: () => { fell = true; },
        onCleanMove: (label) => { if (label === 'BOUNCE!') bounced = true; }
      });
      if (fell || (otter.onGround && otter.x >= c2.x)) break;
    }
    assert.equal(bounced, true, `Austin jump ${distBeforePad}px before pad must land on pad and bounce`);
    assert.equal(fell, false, `Austin jump ${distBeforePad}px before pad must not fall`);
    assert.ok(otter.x >= c2.x && otter.onGround, `Austin jump ${distBeforePad}px before pad must land on C2 (ended at ${otter.x})`);
  }

  // 5e. Over open air after Austin roof edge, second tap must still do nothing
  simGapDoubleTap(austin, 17910, [40, 80]);

  // 5f. Widened pad pull (up to 300px) + Luke's NY catch ledges: no early jump 150..300px before any edge pad falls
  const ny = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels/ny_rooftop_greybox_v1.json'), 'utf8'));
  const nyLedgeIds = new Set((ny.ledges || []).map((l) => l.id));
  assert.ok(
    [...nyLedgeIds].some((id) => /A2|a2/.test(id)) &&
      [...nyLedgeIds].some((id) => /C2|c2/.test(id)) &&
      [...nyLedgeIds].some((id) => /C3|c3/.test(id)) &&
      nyLedgeIds.has('D2_gap_catch_ledge'),
    'New York level must include A2, C2, C3, and D2 catch ledges'
  );
  // Post-vault / coyote-drop 80ms touch tap off D2_duct_2 (150..300px before D2_final_mega_steam_vent) must pull onto pad and bounce
  {
    const duct = ny.platforms.find((p) => p.id === 'D2_duct_2');
    const pad = ny.bounce_pads.find((b) => b.id === 'D2_final_mega_steam_vent');
    const d3 = ny.platforms.find((p) => p.id === 'D3');
    for (const d of [300, 290, 280, 275, 265, 255, 244, 235, 220, 206, 180, 150]) {
      const tapX = pad.x - d;
      const lvl = new LevelRuntime(structuredClone(ny), {});
      const otter = new OtterPlayer();
      otter.reset({ x: duct.x + 5, feet_y: duct.y }, 400);
      otter.vx = lvl.getTargetSpeedAtX(duct.x);
      let tapped = false;
      let tapT = 0;
      let bounced = false;
      let fell = false;
      let simTime = 0;
      const dt = 1 / 60;
      for (let i = 0; i < 240; i++) {
        simTime += dt;
        let actionPending = false;
        if (!tapped && otter.x >= tapX) {
          actionPending = true;
          tapped = true;
          tapT = simTime;
        }
        const held = tapped && simTime - tapT < 0.08;
        otter.update(
          dt,
          simTime,
          {
            actionHeld: held,
            dropHeld: false,
            consumeActionPress: () => {
              const p = actionPending;
              actionPending = false;
              return p;
            },
            consumeDropPress: () => false
          },
          lvl,
          { onPitFall: () => { fell = true; } }
        );
        if (otter.state === 'bounce') bounced = true;
        if (fell || (otter.onGround && otter.x >= d3.x)) break;
      }
      assert.equal(fell, false, `NY D2 post-vault touch tap ${d}px before pad must not fall`);
      assert.equal(bounced, true, `NY D2 post-vault touch tap ${d}px before pad must hit pad and bounce`);
    }
    // Verify D2_gap_catch_ledge catches an unpulled jump launched past the pad from x=26954
    const nyNoPad = structuredClone(ny);
    nyNoPad.bounce_pads = nyNoPad.bounce_pads.filter((b) => b.id !== 'D2_final_mega_steam_vent');
    const lvlNoPad = new LevelRuntime(nyNoPad, {});
    const otterCatch = new OtterPlayer();
    otterCatch.reset({ x: 26850, feet_y: 615 }, 400);
    otterCatch.vx = lvlNoPad.getTargetSpeedAtX(26850);
    let tapped = false;
    let tapT = 0;
    let caughtLedge = false;
    let fell = false;
    let simTime = 0;
    for (let i = 0; i < 300; i++) {
      simTime += 1 / 60;
      let actionPending = false;
      if (!tapped && otterCatch.x >= 26954) {
        actionPending = true;
        tapped = true;
        tapT = simTime;
      }
      otterCatch.update(
        1 / 60,
        simTime,
        {
          actionHeld: tapped && simTime - tapT < 0.08,
          dropHeld: false,
          consumeActionPress: () => {
            const p = actionPending;
            actionPending = false;
            return p;
          },
          consumeDropPress: () => false
        },
        lvlNoPad,
        { onPitFall: () => { fell = true; } }
      );
      if (otterCatch.onGround && otterCatch.x >= 27200 && otterCatch.x <= 27620 && Math.abs(otterCatch.y + otterCatch.h - 690) < 12) {
        caughtLedge = true;
        break;
      }
      if (fell) break;
    }
    assert.equal(fell, false, 'NY D2 unpulled overshoot from x=26954 must not fall');
    assert.equal(caughtLedge, true, 'NY D2_gap_catch_ledge must catch an unpulled overshoot from x=26954');
  }
  for (const cityId of ['sf', 'london', 'ny', 'austin', 'dc', 'singapore', 'tokyo']) {
    const cityData = JSON.parse(
      fs.readFileSync(path.join(ROOT, `levels/${cityId}_rooftop_greybox_v1.json`), 'utf8')
    );
    for (const pad of cityData.bounce_pads || []) {
      const roof = cityData.platforms.find(
        (p) =>
          p.type === 'roof' &&
          pad.x >= p.x &&
          pad.x <= p.x + p.w + 20 &&
          Math.abs(p.y - (pad.y + pad.h)) <= 40
      );
      if (!roof) continue;
      if (roof.x + roof.w - (pad.x + pad.w) > 120) continue;
      for (const d of [150, 175, 200, 225, 250, 275, 300]) {
        const jumpX = pad.x - d;
        if (jumpX < roof.x + 20) continue;
        const hasObs = cityData.platforms.some(
          (p) => p.type !== 'roof' && p.x + p.w >= jumpX - 10 && p.x <= pad.x + 10
        );
        if (hasObs) continue;
        const lvl = new LevelRuntime(structuredClone(cityData), {});
        const otter = new OtterPlayer();
        otter.reset({ x: Math.max(roof.x + 10, jumpX - 100), feet_y: roof.y }, 400);
        let jumped = false;
        let fell = false;
        let simTime = 0;
        const dt = 1 / 60;
        for (let i = 0; i < 240; i++) {
          simTime += dt;
          let actionPending = false;
          if (!jumped && otter.x >= jumpX) {
            actionPending = true;
            jumped = true;
          }
          otter.update(
            dt,
            simTime,
            {
              actionHeld: false,
              dropHeld: false,
              consumeActionPress: () => {
                const p = actionPending;
                actionPending = false;
                return p;
              },
              consumeDropPress: () => false
            },
            lvl,
            { onPitFall: () => { fell = true; } }
          );
          if (fell || (otter.onGround && otter.x > roof.x + roof.w + 20)) break;
        }
        assert.equal(fell, false, `${cityId} ${pad.id} early jump ${d}px before pad must not fall`);
      }
    }
  }
  // 5g. Singapore D0_orchard_bounce: 20-frame hold pressed 295..350px before pad (incl. 35 frames before trigger at 435 px/s) must pull onto pad and clear gap
  {
    const sg = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'levels/singapore_rooftop_greybox_v1.json'), 'utf8')
    );
    const pad = sg.bounce_pads.find((b) => b.id === 'D0_orchard_bounce');
    const d0 = sg.platforms.find((p) => p.id === 'D0_garden_roof');
    const d1 = sg.platforms.find((p) => p.id === 'D1_orchard_roof');
    for (const d of [295, 300, 301, 302, 310, 330, 350]) {
      const lvl = new LevelRuntime(structuredClone(sg), {});
      const otter = new OtterPlayer();
      const speed = lvl.getTargetSpeedAtX(pad.x - d);
      otter.reset({ x: pad.x - d, feet_y: d0.y }, speed);
      let fell = false;
      let bounced = false;
      let simTime = 0;
      const dt = 1 / 60;
      for (let i = 0; i < 240; i++) {
        simTime += dt;
        let actionPending = i === 0;
        otter.update(
          dt,
          simTime,
          {
            actionHeld: i < 20,
            dropHeld: false,
            consumeActionPress: () => {
              const p = actionPending;
              actionPending = false;
              return p;
            },
            consumeDropPress: () => false
          },
          lvl,
          {
            onCleanMove: (label) => { if (label === 'BOUNCE!') bounced = true; },
            onPitFall: () => { fell = true; }
          }
        );
        if (fell || (otter.onGround && otter.x >= d1.x)) break;
      }
      assert.equal(fell, false, `Singapore D0_orchard_bounce 20-frame hold ${d}px before pad must not fall`);
      assert.equal(bounced, true, `Singapore D0_orchard_bounce 20-frame hold ${d}px before pad must bounce`);
      assert.ok(otter.onGround && otter.x >= d1.x, `Singapore D0_orchard_bounce 20-frame hold ${d}px before pad must land on D1`);
    }
  }
  // 5h. London D4_mega_bounce: P18 at x=27390 is collected across the 50..300px cruise-sized pull window (both cruise and +30px/s), and d=301..305 still bounces cleanly
  {
    const lon = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'levels/london_rooftop_greybox_v1.json'), 'utf8')
    );
    const pad = lon.bounce_pads.find((b) => b.id === 'D4_mega_bounce');
    const d3 = lon.platforms.find((p) => p.id === 'D3');
    const d4 = lon.platforms.find((p) => p.id === 'D4');
    const p18 = lon.pickups.find((p) => p.id === 'P18');
    assert.equal(p18.x, 27390, 'London P18 must be at x=27390 on the D4 mega-bounce arc');
    for (const speedOffset of [0, 30]) {
      for (const d of [50, 100, 150, 200, 250, 300, 301, 305]) {
        const lvl = new LevelRuntime(structuredClone(lon), {});
        const otter = new OtterPlayer();
        const speed = lvl.getTargetSpeedAtX(pad.x - d) + speedOffset;
        otter.reset({ x: pad.x - d, feet_y: d3.y }, speed);
        let bounced = false;
        let fell = false;
        let minDist = Infinity;
        let simTime = 0;
        const dt = 1 / 60;
        for (let i = 0; i < 160; i++) {
          simTime += dt;
          let actionPending = i === 0;
          otter.update(
            dt,
            simTime,
            {
              actionHeld: i < 20,
              dropHeld: false,
              consumeActionPress: () => {
                const p = actionPending;
                actionPending = false;
                return p;
              },
              consumeDropPress: () => false
            },
            lvl,
            {
              onCleanMove: (label) => { if (label === 'BOUNCE!') bounced = true; },
              onPitFall: () => { fell = true; }
            }
          );
          const dist = Math.hypot(otter.x + otter.w * 0.5 - p18.x, otter.y + otter.h * 0.5 - p18.y);
          if (dist < minDist) minDist = dist;
          if (fell || (otter.onGround && otter.x >= d4.x)) break;
        }
        assert.equal(fell, false, `London D4_mega_bounce 20-frame hold ${d}px before pad (+${speedOffset}px/s) must not fall`);
        assert.equal(bounced, true, `London D4_mega_bounce 20-frame hold ${d}px before pad (+${speedOffset}px/s) must bounce`);
        assert.ok(otter.onGround && otter.x >= d4.x, `London D4_mega_bounce 20-frame hold ${d}px before pad (+${speedOffset}px/s) must land on D4`);
        if (d <= 300) {
          assert.ok(minDist <= 34, `London D4_mega_bounce P18 must be collected at d=${d} (+${speedOffset}px/s, minDist=${minDist.toFixed(1)})`);
        }
      }
    }
  }
}

// 6. Validate Tokyo kabuki canyon short taps near edge (x=18044..18086, <=0.12s hold) survive every arrival delay
{
  for (const delayS of [0.0, 0.2, 0.5, 0.8]) {
    for (const takeoffX of [18044, 18056, 18068, 18080, 18086]) {
      for (const holdS of [0.0, 0.06, 0.12]) {
        const lvl = new LevelRuntime(structuredClone(tokyo), {});
        const otter = new OtterPlayer();
        const c1 = lvl.platforms.find((p) => p.id === 'C1_before_neon');
        const c2 = lvl.platforms.find((p) => p.id === 'C2_after_neon');
        otter.reset({ x: 17900, feet_y: c1.y }, 400);
        let simTime = delayS;
        let jumped = false;
        let jumpT = -1;
        let fell = false;
        const dt = 1 / 60;
        for (let i = 0; i < 360; i++) {
          simTime += dt;
          lvl.updateMovingPlatforms(simTime, otter.x);
          let actionPending = false;
          if (!jumped && otter.x >= takeoffX) {
            actionPending = true;
            jumped = true;
            jumpT = simTime;
          }
          const actionHeld = jumped && simTime - jumpT < holdS;
          const input = {
            actionHeld,
            dropHeld: false,
            consumeActionPress: () => {
              const p = actionPending;
              actionPending = false;
              return p;
            },
            consumeDropPress: () => false
          };
          otter.update(dt, simTime, input, lvl, {
            onPitFall: () => {
              fell = true;
            }
          });
          if (fell || (otter.onGround && otter.x >= c2.x)) break;
        }
        assert.equal(fell, false, `Tokyo kabuki tap fell (x=${takeoffX}, hold=${holdS}, delay=${delayS})`);
        assert.ok(otter.x >= c2.x, `Tokyo kabuki tap did not reach C2 (x=${takeoffX}, hold=${holdS}, delay=${delayS}, endX=${otter.x})`);
      }
    }
  }
}

// 6b. Validate Austin bat swarm gate arrival sync (BAT1 via swing, BAT2 via truck bounce, BAT3 via C2->C3 gap + C3_crate_1) and dropped second props at B3/B6/C4/D0
{
  const removedProps = ['B3_duct_1', 'B6_crate_2', 'C4_duct_1', 'D0_duct_1'];
  for (const propId of removedProps) {
    assert.equal(
      austin.platforms.some((p) => p.id === propId),
      false,
      `Austin replacement level must drop second prop ${propId}`
    );
  }
  for (const delayS of [0.0, 0.7, 1.5, 2.3, 3.1, 4.0]) {
    // BAT1 via C1_oak_swing
    {
      const lvl = new LevelRuntime(structuredClone(austin), {});
      const b6 = lvl.platforms.find((p) => p.id === 'B6');
      const gate = lvl.batSwarmGates.find((g) => g.id === 'BAT1');
      const hook = lvl.swingHooks.find((h) => h.id === 'C1_oak_swing');
      const otter = new OtterPlayer();
      otter.reset({ x: 16300, feet_y: b6.y }, 400);
      let simTime = delayS;
      let stumbles = 0;
      let cleared = false;
      let closedDuring = false;
      const dt = 1 / 60;
      for (let i = 0; i < 400; i++) {
        simTime += dt;
        lvl.updateMovingPlatforms(simTime, otter.x);
        const cx = otter.x + otter.w * 0.5;
        const inSwing = cx > hook.attach_point.x - 330 && cx < hook.release_hint_x + 20;
        let press = inSwing && otter.onGround && cx > 16460;
        otter.update(
          dt,
          simTime,
          {
            actionHeld: inSwing,
            dropHeld: false,
            consumeActionPress: () => { const p = press; press = false; return p; },
            consumeDropPress: () => false
          },
          lvl,
          {
            onStumble: () => { stumbles += 1; },
            onCleanMove: (label) => { if (label === 'SWARM CLEAR!') cleared = true; }
          }
        );
        if (otter.x + otter.w > gate.x + 8 && otter.x < gate.x + gate.w - 8 && !gate.isOpen) {
          closedDuring = true;
        }
        if (otter.x > gate.x + gate.w + 40) break;
      }
      assert.equal(stumbles, 0, `Austin BAT1 swing arrival must have zero stumbles (delay=${delayS})`);
      assert.equal(closedDuring, false, `Austin BAT1 must remain open during crossing (delay=${delayS})`);
      assert.equal(cleared, true, `Austin BAT1 must award SWARM CLEAR! (delay=${delayS})`);
    }
    // BAT2 via C2_mega_truck bounce
    {
      const lvl = new LevelRuntime(structuredClone(austin), {});
      const c1 = lvl.platforms.find((p) => p.id === 'C1');
      const gate = lvl.batSwarmGates.find((g) => g.id === 'BAT2');
      const otter = new OtterPlayer();
      otter.reset({ x: 17750, feet_y: c1.y }, 400);
      let simTime = delayS;
      let stumbles = 0;
      let cleared = false;
      let closedDuring = false;
      const dt = 1 / 60;
      for (let i = 0; i < 400; i++) {
        simTime += dt;
        lvl.updateMovingPlatforms(simTime, otter.x);
        otter.update(
          dt,
          simTime,
          {
            actionHeld: false,
            dropHeld: false,
            consumeActionPress: () => false,
            consumeDropPress: () => false
          },
          lvl,
          {
            onStumble: () => { stumbles += 1; },
            onCleanMove: (label) => { if (label === 'SWARM CLEAR!') cleared = true; }
          }
        );
        if (otter.x + otter.w > gate.x + 8 && otter.x < gate.x + gate.w - 8 && !gate.isOpen) {
          closedDuring = true;
        }
        if (otter.x > gate.x + gate.w + 40) break;
      }
      assert.equal(stumbles, 0, `Austin BAT2 bounce arrival must have zero stumbles (delay=${delayS})`);
      assert.equal(closedDuring, false, `Austin BAT2 must remain open during crossing (delay=${delayS})`);
      assert.equal(cleared, true, `Austin BAT2 must award SWARM CLEAR! (delay=${delayS})`);
    }
    // BAT3 via C2->C3 gap jump + C3_crate_1 vault
    {
      const lvl = new LevelRuntime(structuredClone(austin), {});
      const c2 = lvl.platforms.find((p) => p.id === 'C2');
      const gate = lvl.batSwarmGates.find((g) => g.id === 'BAT3');
      const otter = new OtterPlayer();
      otter.reset({ x: 19200, feet_y: c2.y }, 400);
      let simTime = delayS;
      let stumbles = 0;
      let cleared = false;
      let closedDuring = false;
      let jumpedGap = false;
      let jumpedCrate = false;
      const dt = 1 / 60;
      for (let i = 0; i < 400; i++) {
        simTime += dt;
        lvl.updateMovingPlatforms(simTime, otter.x);
        let press = false;
        if (!jumpedGap && otter.x >= 19330) { press = true; jumpedGap = true; }
        if (!jumpedCrate && otter.x >= 19800 && otter.onGround) { press = true; jumpedCrate = true; }
        otter.update(
          dt,
          simTime,
          {
            actionHeld: false,
            dropHeld: false,
            consumeActionPress: () => { const p = press; press = false; return p; },
            consumeDropPress: () => false
          },
          lvl,
          {
            onStumble: () => { stumbles += 1; },
            onCleanMove: (label) => { if (label === 'SWARM CLEAR!') cleared = true; }
          }
        );
        if (otter.x + otter.w > gate.x + 8 && otter.x < gate.x + gate.w - 8 && !gate.isOpen) {
          closedDuring = true;
        }
        if (otter.x > gate.x + gate.w + 40) break;
      }
      assert.equal(stumbles, 0, `Austin BAT3 gap+vault arrival must have zero stumbles (delay=${delayS})`);
      assert.equal(closedDuring, false, `Austin BAT3 must remain open during crossing (delay=${delayS})`);
      assert.equal(cleared, true, `Austin BAT3 must award SWARM CLEAR! (delay=${delayS})`);
    }
  }
}

// 7. Validate mobile UX & performance guards (rotate prompt, touch/overscroll locks, tab-hide pause, adaptive DPR, audio unlock)
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  const gameJs = fs.readFileSync(path.join(ROOT, 'js', 'game.js'), 'utf8');
  const audioJs = fs.readFileSync(path.join(ROOT, 'js', 'audio.js'), 'utf8');
  assert.ok(html.includes('id="rotate-overlay"') && html.includes('rotate-otter-sprite'), 'index.html must include portrait rotate overlay with otter sprite');
  assert.ok(html.includes('viewport-fit=cover') && html.includes('user-scalable=no'), 'index.html viewport must lock zoom and support safe areas');
  assert.ok(css.includes('overscroll-behavior: none') && css.includes('touch-action: none'), 'style.css must disable pull-to-refresh and double-tap zoom');
  assert.ok(css.includes('env(safe-area-inset-top)') && css.includes('env(safe-area-inset-bottom)'), 'style.css must respect notch/home-bar safe areas');
  assert.ok(css.includes('otter_idle.webp'), 'rotate prompt must use canonical Devin otter sprite');
  assert.ok(gameJs.includes('updateAdaptiveDpr') && gameJs.includes('visibilitychange') && gameJs.includes('syncPortraitGate'), 'game.js must wire adaptive DPR, tab-hide pause, and portrait gate');
  assert.ok(gameJs.includes('usedTestDeliveryHook') && gameJs.includes('if (!usedTestDeliveryHook)'), 'game.js must keep triggerDeliveryForTest from saving best score/time');
  assert.ok(gameJs.includes('function computeScoreBreakdown') && gameJs.includes('Distance +${breakdown.distScore}') && gameJs.includes('Time Bonus +${breakdown.timeBonus}'), 'game.js result breakdown must share computeScoreBreakdown and include Distance');
  assert.ok(gameJs.includes("els.resultNewBest.classList.toggle('hidden', !delivered || !isNewBest)"), 'game.js must not show NEW BEST! badge on failed PR DROPPED runs');
  assert.ok(audioJs.includes('_bindFirstGestureUnlock') && audioJs.includes('suspend()'), 'audio.js must unlock on first gesture and suspend when hidden');

  // 7b. Validate phone_art.json <-> js/phone-art.js parity and WebP blob headers
  const phoneManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'phone_art.json'), 'utf8'));
  assert.deepEqual(PHONE_ART_MAP, phoneManifest.files, 'js/phone-art.js PHONE_ART_MAP must match assets/phone_art.json 1:1');
  for (const [origPath, phonePath] of Object.entries(phoneManifest.files)) {
    const origAbs = path.join(ROOT, origPath);
    const phoneAbs = path.join(ROOT, phonePath);
    assert.ok(fs.existsSync(origAbs), `Original asset missing for phone art key: ${origPath}`);
    assert.ok(fs.existsSync(phoneAbs), `Phone asset missing: ${phonePath}`);
    const buf = fs.readFileSync(phoneAbs);
    assert.ok(buf.length > 100 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP', `Invalid WebP phone asset: ${phonePath}`);
  }
  // 7c. Regression check: baked far/mid skyline caches must not lock in default teal before city bindings arrive
  {
    const { GameRenderer } = await import('../js/renderer.js');
    const prevDocument = globalThis.document;
    const makeMockCtx = () => {
      const fills = [];
      return {
        fills,
        createLinearGradient() {
          const stops = [];
          return { stops, addColorStop(t, color) { stops.push([t, color]); } };
        },
        fillRect() { fills.push(this.fillStyle); },
        drawImage() {},
        save() {},
        restore() {},
        createPattern() { return null; },
        translate() {},
        clearRect() {},
        beginPath() {},
        ellipse() {},
        arc() {},
        fill() {}
      };
    };
    const makeMockCanvas = (w = 1280, h = 720) => {
      const ctx = makeMockCtx();
      return { width: w, height: h, _ctx: ctx, getContext() { return ctx; } };
    };
    globalThis.document = { createElement: () => makeMockCanvas() };
    try {
      const renderer = new GameRenderer();
      const sfCity = { id: 'sf', assets: { skylineFar: 'assets/props/skyline_far_wide.webp', skylineMid: 'assets/props/skyline_mid.webp' } };
      const sfLevel = { city: sfCity, bindings: {} };
      const mainCtx = makeMockCtx();
      for (const cityId of ['tokyo', 'singapore', 'austin', 'london', 'dc']) {
        const bindings = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels', `${cityId}_rooftop_art_bindings_v1.json`), 'utf8'));
        const expectedFirstColor = bindings.sky.stops[0].color;
        const farUrl = `assets/cities/${cityId}/${cityId}_skyline_far.webp`;
        const midUrl = `assets/cities/${cityId}/${cityId}_skyline_mid.webp`;
        const city = { id: cityId, assets: { skylineFar: farUrl, skylineMid: midUrl } };
        const farImg = { src: farUrl, naturalWidth: 4096, naturalHeight: 320, width: 4096, height: 320 };
        const midImg = { src: midUrl, naturalWidth: 1024, naturalHeight: 360, width: 1024, height: 360 };
        renderer.cityImgCache.set(farUrl, farImg);
        renderer.cityImgCache.set(midUrl, midImg);

        // Case 1: picker switch sets activeCity before level swaps from SF
        renderer.activeCity = city;
        renderer._drawSkyAndParallax(mainCtx, 0, 0, 1280, 720, 0, sfLevel);
        // Case 2: city level renders once before bindings arrive (default teal)
        renderer._drawSkyAndParallax(mainCtx, 0, 0, 1280, 720, 0, { city, bindings: null });
        // Now real bindings arrive: baked far & mid skylines must re-bake with the city's own sky stops
        renderer._drawSkyAndParallax(mainCtx, 0, 0, 1280, 720, 0, { city, bindings });

        const skySig = bindings.sky.stops.map((st) => `${st.y ?? 0}:${st.color}`).join('|');
        const farBaked = renderer._farSkylineCache.get(`${cityId}:${skySig}:${farUrl}:4096x320`);
        const midBaked = renderer._midSkylineCache.get(`${cityId}:${skySig}:${midUrl}`);
        assert.ok(farBaked, `${cityId} far skyline must be cached under its sky-stop signature`);
        assert.ok(midBaked, `${cityId} mid skyline must be cached under its sky-stop signature`);
        assert.equal(farBaked._ctx.fills[0].stops[0][1], expectedFirstColor, `${cityId} far skyline must bake its own sky color, not default teal`);
        assert.equal(midBaked.bot._ctx.fills[0].stops[0][1], expectedFirstColor, `${cityId} mid skyline must bake its own sky color, not default teal`);
      }
    } finally {
      globalThis.document = prevDocument;
    }
  }

  // 7d. Validate drawn_art.json <-> js/phone-art.js parity, phone-only engineer gating, and warm-up pipeline
  {
    const drawnManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'drawn_art.json'), 'utf8'));
    assert.deepEqual(
      Object.keys(DRAWN_ART_MAP).sort(),
      Object.keys(drawnManifest.sheets).sort(),
      'js/phone-art.js DRAWN_ART_MAP keys must match assets/drawn_art.json 1:1'
    );
    for (const [origPath, meta] of Object.entries(drawnManifest.sheets)) {
      const mapped = DRAWN_ART_MAP[origPath];
      assert.equal(mapped.file, meta.file, `DRAWN_ART_MAP file mismatch for ${origPath}`);
      assert.equal(mapped.sheetScale, meta.sheetScale, `DRAWN_ART_MAP sheetScale mismatch for ${origPath}`);
      if (meta.atlas) {
        assert.equal(mapped.atlas, meta.atlas, `DRAWN_ART_MAP atlas mismatch for ${origPath}`);
        assert.ok(fs.existsSync(path.join(ROOT, meta.atlas)), `Missing drawn atlas JSON: ${meta.atlas}`);
      }
      assert.ok(fs.existsSync(path.join(ROOT, origPath)), `Original sheet missing: ${origPath}`);
      const drawnAbs = path.join(ROOT, meta.file);
      assert.ok(fs.existsSync(drawnAbs), `Drawn sheet missing: ${meta.file}`);
      const buf = fs.readFileSync(drawnAbs);
      assert.ok(buf.length > 100 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP', `Invalid WebP drawn sheet: ${meta.file}`);
    }

    const prevWindow = globalThis.window;
    try {
      globalThis.window = { innerWidth: 1280, innerHeight: 720 };
      assert.equal(resolveDrawnArt('assets/engineer/engineer_atlas.webp'), null, 'Drawn engineer atlas must be phones-only');
      assert.equal(resolveDrawnArt('assets/sprites/bug_tackle.webp')?.file, 'assets/sprites/drawn/bug_tackle.webp');
      globalThis.window = { innerWidth: 390, innerHeight: 844 };
      assert.equal(resolveDrawnArt('assets/engineer/engineer_atlas.webp')?.atlas, 'assets/engineer/drawn/engineer_atlas.json');
      globalThis.window = { innerWidth: 844, innerHeight: 390 };
      assert.equal(resolveDrawnArt('assets/engineer/engineer_atlas.webp')?.atlas, 'assets/engineer/drawn/engineer_atlas.json');
    } finally {
      globalThis.window = prevWindow;
    }

    const { GameRenderer } = await import('../js/renderer.js');
    const prevCreateBitmap = globalThis.createImageBitmap;
    const prevDocument = globalThis.document;
    const createdBitmaps = [];
    const bitmapSources = [];
    globalThis.createImageBitmap = async (src, opts) => {
      bitmapSources.push(src);
      const bm = {
        width: opts?.resizeWidth || src.naturalWidth || src.width || 1920,
        height: opts?.resizeHeight || src.naturalHeight || src.height || 200,
        closed: false,
        close() { this.closed = true; this.width = 0; this.height = 0; }
      };
      createdBitmaps.push(bm);
      return bm;
    };
    try {
      const renderer = new GameRenderer();
      renderer.engineerAtlas = { frameWidth: 288 };
      assert.equal(renderer._getEngineerScale(), 0.25);
      renderer.engineerAtlas = { frameWidth: 144 };
      assert.equal(renderer._getEngineerScale(), 0.5);

      const mockBugImg = { naturalWidth: 1920, naturalHeight: 200, width: 1920, height: 200, _isSpriteHandle: true };
      const mockBlob = { size: 124302, type: 'image/webp' };
      const pendingFull = { width: 1920, height: 200, closed: false, close() { this.closed = true; this.width = 0; this.height = 0; } };
      renderer._spriteBlobs.set(mockBugImg, mockBlob);
      renderer._spritePendingBitmaps.set(mockBugImg, pendingFull);
      const bm1 = await renderer._warmSpriteBitmap(mockBugImg);
      assert.equal(bm1, pendingFull, 'Drawn bug_tackle reuses pending 1:1 ImageBitmap without extra decode or downscale');
      assert.equal(pendingFull.closed, false, 'Reused 1:1 ImageBitmap stays open');
      assert.equal(renderer._scaledSpriteCache.get(mockBugImg)?.scale, 1, 'Cached bitmap stays at native scale 1');
      assert.equal(renderer._spriteBlobs.has(mockBugImg), false, 'Raw Blob reference is released once 1:1 bitmap is cached');
      assert.equal(renderer._getScaledSprite(mockBugImg), bm1);
      assert.equal(renderer._gpuWarmQueue.length, 1);

      const mockEngImg = { naturalWidth: 1440, naturalHeight: 432, width: 1440, height: 432, _isSpriteHandle: true };
      const mockEngBlob = { size: 102416, type: 'image/webp' };
      const pendingEng = { width: 1440, height: 432, closed: false, close() { this.closed = true; this.width = 0; this.height = 0; } };
      renderer._spriteBlobs.set(mockEngImg, mockEngBlob);
      renderer._spritePendingBitmaps.set(mockEngImg, pendingEng);
      const bmEng = await renderer._warmSpriteBitmap(mockEngImg);
      assert.equal(bmEng, pendingEng, 'Drawn engineer atlas keeps native 1:1 ImageBitmap without second downscale');
      assert.equal(bmEng.width, 1440, 'Engineer atlas preserves full drawn width for crisp DPR 1/2/3 rendering');
      assert.equal(pendingEng.closed, false, 'Reused engineer ImageBitmap stays open');
      assert.equal(createdBitmaps.length, 0, 'Pending 1:1 bitmaps must not trigger redundant createImageBitmap resize');

      // When no pending bitmap exists, _warmSpriteBitmap decodes from Blob at native 1:1 without resize options
      const decodeOpts = [];
      const prevImpl = globalThis.createImageBitmap;
      globalThis.createImageBitmap = async (src, opts) => {
        decodeOpts.push(opts);
        return prevImpl(src, opts);
      };
      try {
        const blobOnlyHandle = { naturalWidth: 1120, naturalHeight: 224, width: 1120, height: 224, _isSpriteHandle: true };
        const blobOnly = { size: 34140, type: 'image/webp', width: 1120, height: 224 };
        renderer._spriteBlobs.set(blobOnlyHandle, blobOnly);
        const bmFromBlob = await renderer._warmSpriteBitmap(blobOnlyHandle);
        assert.equal(bitmapSources[0], blobOnly, '_warmSpriteBitmap must decode from Blob off-thread when pending bitmap is absent');
        assert.equal(decodeOpts[0], undefined, '_warmSpriteBitmap must not pass resizeWidth/resizeHeight pre-downscale options');
        assert.equal(bmFromBlob.width, 1120, 'Decoded Blob bitmap preserves native width');
        assert.equal(renderer._scaledSpriteCache.get(blobOnlyHandle)?.scale, 1);
      } finally {
        globalThis.createImageBitmap = prevImpl;
      }

      // In browser DOM environments, _warmSpriteBitmap blits the 1:1 ImageBitmap onto an
      // HTMLCanvasElement backing surface and immediately closes the ImageBitmap so GPU-accelerated
      // Canvas 2D samples directly without trilinear mipmap softening or duplicate pixel memory.
      {
        const prevDoc = globalThis.document;
        const createdCanvases = [];
        globalThis.document = {
          createElement(tag) {
            assert.equal(tag, 'canvas');
            const blitDraws = [];
            const canvas = {
              width: 0,
              height: 0,
              blitDraws,
              getContext(kind) {
                assert.equal(kind, '2d');
                return { drawImage(...args) { blitDraws.push(args); } };
              }
            };
            createdCanvases.push(canvas);
            return canvas;
          }
        };
        try {
          const domRenderer = new GameRenderer();
          const domHandle = { naturalWidth: 2048, naturalHeight: 256, width: 2048, height: 256, _isSpriteHandle: true };
          const domPending = { width: 2048, height: 256, closed: false, close() { this.closed = true; this.width = 0; this.height = 0; } };
          domRenderer._spriteBlobs.set(domHandle, { size: 64000, type: 'image/webp' });
          domRenderer._spritePendingBitmaps.set(domHandle, domPending);
          const surf = await domRenderer._warmSpriteBitmap(domHandle);
          assert.equal(createdCanvases.length, 1, 'Browser path must allocate a 1:1 canvas backing surface');
          assert.equal(surf, createdCanvases[0], 'Cached surface must be the 1:1 canvas');
          assert.equal(surf.width, 2048);
          assert.equal(surf.height, 256);
          assert.equal(surf.blitDraws.length, 1);
          assert.equal(surf.blitDraws[0][0], domPending);
          assert.equal(domPending.closed, true, 'Source ImageBitmap must be closed immediately after 1:1 blit to keep decoded memory flat');
          assert.equal(domRenderer._scaledSpriteCache.get(domHandle)?.scale, 1);
          assert.equal(domRenderer._spriteBlobs.has(domHandle), false);
          assert.equal(domRenderer._gpuWarmQueue[0], surf);
        } finally {
          if (prevDoc === undefined) delete globalThis.document;
          else globalThis.document = prevDoc;
        }
      }

      const draws = [];
      const mockCtx = {
        save() {},
        restore() {},
        drawImage(...args) { draws.push(args); }
      };
      renderer._flushGpuWarmQueue(mockCtx, 0, 1);
      assert.equal(draws.length, 1, 'Flush must execute 1x1 Canvas 2D drawImage to warm Skia texture cache');
      assert.equal(renderer._gpuWarmQueue.length, 2);

      // 7e. Regression: rotation firing mid-deferred-decode keeps every sprite registered at native
      // orientation-independent scale 1 (no stale landscape-scale mismatch after rotation).
      {
        const rotRenderer = new GameRenderer();
        rotRenderer._lastIsPortrait = false; // start in landscape
        const runHandle = { naturalWidth: 1024, naturalHeight: 256, width: 1024, height: 256, _isSpriteHandle: true };
        const bounceHandle = { naturalWidth: 896, naturalHeight: 224, width: 896, height: 224, _isSpriteHandle: true };
        const idleHandle = { naturalWidth: 1024, naturalHeight: 320, width: 1024, height: 320, _isSpriteHandle: true };
        const runBlob = { id: 'otter:run', width: 1024, height: 256 };
        const bounceBlob = { id: 'otter:bounce', width: 896, height: 224 };
        const idleBlob = { id: 'bug:idle', width: 1024, height: 320 };
        rotRenderer._spriteBlobs.set(runHandle, runBlob);
        rotRenderer._spriteBlobs.set(bounceHandle, bounceBlob);
        rotRenderer._spriteBlobs.set(idleHandle, idleBlob);
        rotRenderer._spriteSheetScales.set(bounceHandle, 0.875);
        rotRenderer._spriteSheetScales.set(idleHandle, 1);

        await rotRenderer._warmAndRegisterSprite('otter:run', runHandle, 'otter');
        assert.equal(rotRenderer._scaledSpriteCache.get(runHandle)?.scale, 1, 'otter:run stays at native 1:1 scale');

        let releaseBounce = null;
        let bounceDecodeStarted = null;
        const bounceStartedPromise = new Promise((r) => { bounceDecodeStarted = r; });
        const prevBitmapFn = globalThis.createImageBitmap;
        globalThis.createImageBitmap = async (src, opts) => {
          if (src === bounceBlob && !releaseBounce) {
            bounceDecodeStarted();
            await new Promise((r) => { releaseBounce = r; });
          }
          return prevBitmapFn(src, opts);
        };
        try {
          const bounceJob = rotRenderer._warmAndRegisterSprite('otter:bounce', bounceHandle, 'otter');
          await bounceStartedPromise;

          // Rotate to portrait while otter:bounce is mid-decode
          rotRenderer._lastIsPortrait = true;
          rotRenderer._rewarmSpritesForOrientation(true);

          releaseBounce();
          await bounceJob;
          await rotRenderer._warmAndRegisterSprite('bug:idle', idleHandle, 'bug');

          assert.equal(rotRenderer.spriteImgs.get('otter:bounce'), bounceHandle, 'otter:bounce must register after rotation');
          assert.equal(rotRenderer._scaledSpriteCache.get(bounceHandle)?.scale, 1, 'otter:bounce stays at native 1:1 scale after rotation');
          assert.equal(rotRenderer._scaledSpriteCache.get(idleHandle)?.scale, 1, 'bug:idle warms at native 1:1 scale');
          assert.equal(rotRenderer._scaledSpriteCache.get(runHandle)?.scale, 1, 'otter:run remains at native 1:1 scale without re-decode');
        } finally {
          globalThis.createImageBitmap = prevBitmapFn;
        }
      }
    } finally {
      globalThis.createImageBitmap = prevCreateBitmap;
      globalThis.document = prevDocument;
    }
  }
}

console.log('Parcel Protocol smoke checks passed (level JSON, 7-panel cinematic, engineer atlas, per-city storage, gap fast-drop guard, Tokyo kabuki canyon, 150-300px pad pull, mobile UX & perf guards, phone art manifest, drawn art & sprite warm-up, skyline sky-cache regression).');
