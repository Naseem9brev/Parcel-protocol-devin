import { PHYSICS } from './config.js';
import { sound } from './audio.js';

export class OtterPlayer {
  constructor() {
    this.w = 40;
    this.h = 30;
    this.reset({ x: 80, feet_y: 627 }, 350);
  }

  reset(spawn, startSpeed = 350) {
    this.w = 40;
    this.h = 30;
    this.x = spawn.x;
    this.y = spawn.feet_y - this.h;
    this.vx = startSpeed;
    this.vy = 0;

    this.state = 'run'; // run | jump | fall | vault | bounce | ledge_hang | ledge_pull | swing | fast_drop | stumble | delivered | caught
    this.onGround = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpHoldTimer = 0;
    this.edgeJumpBuffer = null;
    this.stumbleTimer = 0;
    this.speedBoostTimer = 0;
    this.vaultTimer = 0;
    this.ledgeHangTimer = 0;
    this.ledgePullTimer = 0;
    this.activeLedge = null;
    this.ledgeTargetX = 0;
    this.ledgeTargetY = 0;

    this.activeSwing = null;
    this.swingAngle = 0;
    this.swingTimer = 0;

    this.hitsTaken = 0;
    this.chainCount = 0;
    this.runCycle = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.ridingPlatform = null;
    this.pendingCleanVaults = [];
    this.bufferedHoldBoost = false;
    this.bounceLockTimer = 0;
  }

  triggerStumble() {
    if (this.stumbleTimer > 0.15) return false;
    this.stumbleTimer = PHYSICS.stumbleDuration;
    this.speedBoostTimer = 0;
    this.hitsTaken += 1;
    this.chainCount = 0;
    this.state = 'stumble';
    this.squashX = 1.25;
    this.squashY = 0.78;
    sound.stumble();
    return true;
  }

  update(dt, simTime, input, level, callbacks) {
    if (this.state === 'delivered' || this.state === 'caught') return;

    const meta = level.meta;
    const gravity = meta.gravity_px_s2 || 2400;
    const jumpVel = meta.jump?.velocity_px_s || -980;
    const holdMult = meta.jump?.hold_multiplier || 1.08;
    const coyoteMax = Math.max(0.13, meta.jump?.coyote_s || 0.13);
    const bufferMax = Math.max(0.16, meta.jump?.buffer_s || 0.16);

    const actionPressed = input.consumeActionPress();
    const dropPressed = input.consumeDropPress();

    this.bounceLockTimer = Math.max(0, this.bounceLockTimer - dt);

    if (actionPressed && this.bounceLockTimer <= 0) {
      this.jumpBufferTimer = bufferMax;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.onGround) {
      this.coyoteTimer = coyoteMax;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    this.vaultTimer = Math.max(0, this.vaultTimer - dt);

    // Relax squash/stretch back to 1
    this.squashX += (1 - this.squashX) * Math.min(1, dt * 14);
    this.squashY += (1 - this.squashY) * Math.min(1, dt * 14);

    let targetSpeed = level.getTargetSpeedAtX(this.x);
    if (this.stumbleTimer > 0) {
      targetSpeed *= PHYSICS.stumbleSpeedFactor;
    } else if (this.speedBoostTimer > 0) {
      targetSpeed += PHYSICS.bounceSpeedBoost;
    }

    // 1. SWING STATE
    if (this.state === 'swing' && this.activeSwing) {
      const hook = this.activeSwing;
      this.swingTimer += dt;
      this.swingAngle += PHYSICS.swingAngularSpeed * dt;

      const L = hook.cable_length_px || 160;
      const cx = hook.anchor.x + Math.sin(this.swingAngle) * L;
      const cy = hook.anchor.y + Math.cos(this.swingAngle) * L;
      this.x = cx - this.w * 0.5;
      this.y = cy - this.h * 0.5;

      const nearRelease =
        this.x >= (hook.release_hint_x - 70) ||
        this.swingAngle >= 0.72 ||
        (actionPressed && this.swingTimer > 0.12);

      if (nearRelease) {
        this.activeSwing = null;
        this.state = 'jump';
        this.vx = Math.max(targetSpeed + PHYSICS.swingReleaseVxBoost, 480);
        this.vy = PHYSICS.swingReleaseVy;
        this.speedBoostTimer = 0.65;
        this.squashX = 0.85;
        this.squashY = 1.22;
        this.chainCount += 1;
        sound.jump();
        callbacks.onCleanMove?.('SWING!', 'swing', this.x, this.y);
      }
      return;
    }

    // 2. LEDGE HANG STATE
    if (this.state === 'ledge_hang' && this.activeLedge) {
      this.ledgeHangTimer += dt;
      this.vx = 0;
      this.vy = 0;

      // Jump/tap (or buffered/held) pulls otter cleanly up and forward!
      if (actionPressed || this.jumpBufferTimer > 0 || this.ledgeHangTimer > 0.18) {
        const l = this.activeLedge;
        const isPracticeLedge = /practice/i.test(l.id || '') || (Array.isArray(l.tags) && l.tags.includes('practice'));
        this.activeLedge = null;
        this.jumpBufferTimer = 0;
        this.state = 'jump';
        this.x = l.x + 8;
        this.y = l.y - this.h - 4;
        this.vx = targetSpeed * 1.06;
        this.vy = jumpVel * 0.88;
        this.onGround = false;
        this.squashX = 0.84;
        this.squashY = 1.24;
        sound.mantle();
        if (!isPracticeLedge) {
          this.chainCount += 1;
          callbacks.onCleanMove?.('LEDGE VAULT!', 'ledge', this.x, this.y);
        }
      }
      return;
    }

    // Smooth horizontal velocity
    this.vx += (targetSpeed - this.vx) * Math.min(1, dt * 8.5);

    // Carry horizontal delta if standing on moving scaffold
    if (this.onGround && this.ridingPlatform) {
      this.x += this.ridingPlatform.x - this.ridingPlatform.prevX;
    }
    this.ridingPlatform = null;

    // 3. FAST-DROP input (one-button context press inside a fast-drop zone, plus legacy Down/S)
    // Disabled when over open air (no safe footing below, including bounce pads) or during bounce lock.
    // Sustained Down-hold only activates once descending (vy >= 0) so holding Down at jump takeoff never cancels a jump.
    const inDropZone = level.fastDropZones.some((z) => {
      const cx = this.x + this.w * 0.5;
      return cx >= z.x - 45 && cx <= z.x + z.w + 45 && this.y + this.h <= z.y + z.h + 150;
    });
    const dropHeldReady = input.dropHeld && this.vy >= 0;
    if (
      !this.onGround &&
      this.bounceLockTimer <= 0 &&
      ((actionPressed && inDropZone) || dropPressed || dropHeldReady) &&
      this._hasSafeLandingBelow(level)
    ) {
      this.vy = Math.max(this.vy, PHYSICS.fastFallVelocity);
      this.state = 'fast_drop';
      this.squashX = 0.8;
      this.squashY = 1.25;
    }

    // 4. CHECK SWING HOOK GRAB (context action on Space/tap or auto-grab near apex)
    if (!this.onGround) {
      for (const hook of level.swingHooks) {
        if (simTime - hook.usedAt < 1.2) continue;
        const px = this.x + this.w * 0.5;
        const py = this.y + this.h * 0.5;
        const dx = px - hook.attach_point.x;
        const dy = py - hook.attach_point.y;
        const radius = (hook.trigger_radius_px || 85) + 28;
        if (dx * dx + dy * dy <= radius * radius) {
          hook.usedAt = simTime;
          this.activeSwing = hook;
          this.state = 'swing';
          this.swingTimer = 0;
          this.swingAngle = Math.atan2(px - hook.anchor.x, Math.max(20, py - hook.anchor.y));
          this.swingAngle = Math.max(-0.85, Math.min(0.15, this.swingAngle));
          this.jumpBufferTimer = 0;
          sound.climb();
          callbacks.onSpark?.(hook.attach_point.x, hook.attach_point.y, '#2dd4bf');
          return;
        }
      }
    }

    // 5. JUMP EXECUTION (edge early-press buffer — works both on ground and in air — + coyote + landing buffer)
    const findAheadDeadlyEdge = () => {
      const cx = this.x + this.w * 0.5;
      const feetY = this.y + this.h;
      const roof = level.platforms.find(
        (p) =>
          p.type === 'roof' &&
          p.x <= cx + 265 &&
          p.x + p.w >= cx + 32 &&
          (this.onGround ? Math.abs(feetY - p.y) <= 14 : feetY <= p.y + 24 && p.y - feetY <= 220)
      );
      if (!roof) return null;
      const edgeX = roof.x + roof.w;
      const distToEdge = edgeX - cx;
      if (distToEdge < 32 || distToEdge > 265) return null;
      const hasNextFlushRoof = level.platforms.some(
        (p) =>
          p !== roof &&
          p.type === 'roof' &&
          p.x <= edgeX + 40 &&
          p.x + p.w > edgeX + 40
      );
      const hasObstacleBeforeEdge = level.platforms.some(
        (p) =>
          p.isVaultObstacle &&
          p.x + p.w >= this.x - 4 &&
          p.x <= edgeX + 10
      );
      const hasBounceBeforeEdge = level.bouncePads.some(
        (bp) => bp.x + bp.w >= this.x && bp.x <= edgeX + 10
      );
      const hasBatGateBeforeEdge = (level.batSwarmGates || []).some(
        (g) => g.x + g.w >= this.x && g.x <= edgeX + 10
      );
      if (
        hasNextFlushRoof ||
        hasObstacleBeforeEdge ||
        hasBounceBeforeEdge ||
        hasBatGateBeforeEdge
      ) {
        return null;
      }
      return edgeX;
    };

    // Catch early presses made while still airborne before a deadly edge (Vader 5994b6d finding)
    if (actionPressed && !this.onGround && this.coyoteTimer <= 0 && !this.edgeJumpBuffer) {
      const aheadEdgeX = findAheadDeadlyEdge();
      if (aheadEdgeX !== null) {
        this.edgeJumpBuffer = {
          edgeX: aheadEdgeX,
          held: input.actionHeld,
          airborne: true,
          timer: 0.9
        };
        this.jumpBufferTimer = 0;
      }
    }

    let edgeBufferHeldLaunch = false;
    if (this.edgeJumpBuffer) {
      this.edgeJumpBuffer.timer -= dt;
      if (input.actionHeld) this.edgeJumpBuffer.held = true;
      if (this.onGround) this.edgeJumpBuffer.airborne = false;
      const expired = this.edgeJumpBuffer.timer <= 0;
      const leftGroundWithoutAirArm = !this.edgeJumpBuffer.airborne && !this.onGround && this.coyoteTimer <= 0;
      if (expired || leftGroundWithoutAirArm) {
        this.edgeJumpBuffer = null;
      } else if (this.coyoteTimer > 0 && this.x + this.w * 0.5 >= this.edgeJumpBuffer.edgeX - 24) {
        edgeBufferHeldLaunch = Boolean(this.edgeJumpBuffer.held);
        this.jumpBufferTimer = Math.max(this.jumpBufferTimer, bufferMax);
        this.edgeJumpBuffer = null;
      }
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !this.edgeJumpBuffer) {
      let deferToEdgeX = null;
      if (this.onGround && !this.edgeJumpBuffer && !edgeBufferHeldLaunch) {
        deferToEdgeX = findAheadDeadlyEdge();
      }

      if (deferToEdgeX !== null) {
        this.edgeJumpBuffer = {
          edgeX: deferToEdgeX,
          held: input.actionHeld,
          airborne: false,
          timer: 0.9
        };
        this.jumpBufferTimer = 0;
      } else {
        const cx = this.x + this.w * 0.5;
        const feetY = this.y + this.h;
        const maxHoldFlightX = level.getTargetSpeedAtX(this.x) * 0.84;
        const aheadPad = (level.bouncePads || []).find(
          (bp) =>
            bp.x + bp.w * 0.5 > cx + 8 &&
            bp.x - this.x <= Math.max(300, Math.ceil(maxHoldFlightX - (bp.w + 10))) &&
            Math.abs(feetY - (bp.y + bp.h)) <= 60 &&
            !level.platforms.some(
              (p) => p.isVaultObstacle && p.x > cx - 8 && p.x <= bp.x + 10
            )
        );
        if (aheadPad) {
          const distToPad = Math.max(24, aheadPad.x + aheadPad.w * 0.5 - cx);
          const cruiseSpeed = Math.max(targetSpeed, level.getTargetSpeedAtX(this.x));
          const avgVx = Math.max(260, this.vx * 0.25 + cruiseSpeed * 0.75);
          const flightT = distToPad / avgVx;
          const dy = aheadPad.y - feetY;
          this.vy = Math.max(jumpVel, Math.min(-200, dy / flightT - 0.5 * gravity * flightT));
          this.jumpHoldTimer = 0;
          this.bufferedHoldBoost = false;
        } else {
          this.vy = jumpVel;
          this.jumpHoldTimer = 0.16;
          this.bufferedHoldBoost = edgeBufferHeldLaunch;
        }
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.state = 'jump';
        this.squashX = 0.82;
        this.squashY = 1.24;
        sound.jump();
        callbacks.onDust?.(this.x + this.w * 0.5, this.y + this.h);
      }
    }

    // Hold-jump boost (up to hold_multiplier 1.08) or early release cut
    if (this.jumpHoldTimer > 0) {
      this.jumpHoldTimer -= dt;
      const holding = input.actionHeld || this.bufferedHoldBoost;
      if (holding && this.vy < 0) {
        // Slightly sustain upward lift so hold jump matches Luke's 1.08x envelope
        this.vy -= gravity * (holdMult - 1) * 1.45 * dt;
      } else if (!holding && this.vy < -280) {
        this.vy *= Math.pow(PHYSICS.jumpCutMultiplier, dt * 16);
        this.jumpHoldTimer = 0;
      }
      if (this.jumpHoldTimer <= 0) {
        this.bufferedHoldBoost = false;
      }
    }

    const prevX = this.x;
    const prevBottom = this.y + this.h;

    this.x += this.vx * dt;

    // Airborne wind gust zones (Washington D.C.): +x tailwind boost while airborne
    if (!this.onGround && level.windGustZones && level.windGustZones.length) {
      const cx = this.x + this.w * 0.5;
      const cy = this.y + this.h * 0.5;
      for (const z of level.windGustZones) {
        const inZone = cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h;
        if (inZone) {
          const boost = (z.direction === '-x' ? -1 : 1) * (z.boost_px_s || 140);
          this.x += boost * dt;
          if (!z.enteredAt || simTime - z.enteredAt > 1.2) {
            z.enteredAt = simTime;
            this.chainCount += 1;
            callbacks.onCleanMove?.('TAILWIND!', 'vault', cx, this.y);
            callbacks.onSpark?.(this.x, cy, '#fde68a');
          }
          break;
        }
      }
    }

    this.vy += gravity * dt;
    this.y += this.vy * dt;

    this.onGround = false;

    // 6. BOUNCE PADS (checked before static platforms so awnings always launch crisply!)
    for (const pad of level.bouncePads) {
      if (simTime - pad.lastTriggeredAt < 0.25) continue;
      const overlapX = this.x + this.w > pad.x - 10 && this.x < pad.x + pad.w + 10;
      const overlapY = this.y + this.h >= pad.y - 8 && this.y <= pad.y + pad.h + 14;
      if (overlapX && overlapY && this.vy >= -120) {
        pad.lastTriggeredAt = simTime;
        this.y = pad.y - this.h - 2;
        this.vy = pad.power_px_s || -1300;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.jumpHoldTimer = 0;
        this.bufferedHoldBoost = false;
        this.edgeJumpBuffer = null;
        this.bounceLockTimer = 0.12;
        this.speedBoostTimer = 0.45;
        this.state = 'bounce';
        this.squashX = 0.76;
        this.squashY = 1.32;
        this.chainCount += 1;
        sound.boost();
        const isMegaSteam = pad.style === 'mega_steam_vent';
        const isSteam = isMegaSteam || pad.style === 'steam_vent';
        if (isSteam) {
          callbacks.onSteamBurst?.(pad, isMegaSteam);
        }
        const label = isMegaSteam ? 'MEGA STEAM!' : isSteam ? 'STEAM LIFT!' : 'BOUNCE!';
        callbacks.onCleanMove?.(label, 'bounce', pad.x + pad.w * 0.5, pad.y);
        callbacks.onSpark?.(pad.x + pad.w * 0.5, pad.y, '#5eead4');
        break;
      }
    }

    // 7. LEDGE CATCHES (full-width Stage A catch ledges span the gap as forgiving solid ledges)
    for (const l of level.ledges) {
      const hasCatchName = /practice|catch_ledge/i.test(l.id || '') || (Array.isArray(l.tags) && l.tags.includes('practice'));
      const isStageA = (Array.isArray(l.tags) && l.tags.includes('A')) || l.w >= 130;
      const isCatchLedge = hasCatchName && isStageA;
      if (isCatchLedge) {
        const horizOverlap = this.x + this.w > l.x - 10 && this.x < l.x + l.w + 10;
        const landedCatch =
          horizOverlap &&
          this.vy >= 0 &&
          prevBottom <= l.y + 40 &&
          this.y + this.h >= l.y;
        if (landedCatch) {
          this.y = l.y - this.h;
          this.vy = 0;
          this.onGround = true;
          if (simTime - l.usedAt > 1.5) {
            l.usedAt = simTime;
            this.chainCount = 0;
            this.hitsTaken += 1;
            this.stumbleTimer = Math.max(this.stumbleTimer, 0.28);
            this.state = 'stumble';
            sound.climb();
            callbacks.onStumble?.(this.x + this.w * 0.5, l.y);
          } else if (this.state !== 'stumble') {
            this.state = 'run';
          }
        }
        continue;
      }

      if (this.onGround || this.state === 'bounce') continue;
      if (simTime - l.usedAt < 0.7) continue;
      const nearX = this.x + this.w >= l.x - 16 && this.x <= l.x + l.w + 14;
      const nearY = this.y + this.h >= l.y - 16 && this.y <= l.y + 34;
      if (nearX && nearY && this.vy >= -160) {
        l.usedAt = simTime;
        this.activeLedge = l;
        this.state = 'ledge_hang';
        this.ledgeHangTimer = 0;
        this.x = l.x - 6;
        this.y = l.y - 6;
        this.vy = 0;
        sound.climb();
        callbacks.onSpark?.(l.x + l.w * 0.5, l.y, '#2dd4bf');
        return;
      }
    }

    // 8. STATIC PLATFORMS & VAULT OBSTACLES
    for (const p of level.platforms) {
      const horizOverlap = this.x + this.w > p.x + 2 && this.x < p.x + p.w - 2;

      // Top landing (generous step-up tolerance on roof joins so running onto a slightly raised roof never drops through)
      const topSnapTol = p.type === 'roof' ? 44 : 22;
      const landedTop =
        horizOverlap &&
        this.vy >= 0 &&
        prevBottom <= p.y + topSnapTol &&
        this.y + this.h >= p.y;

      if (landedTop) {
        this.y = p.y - this.h;
        this.vy = 0;
        this.onGround = true;

        if (p.isVaultObstacle && !p.vaultAwarded) {
          p.vaultAwarded = true;
          this.vaultTimer = 0.24;
          this.state = 'vault';
          // Queue vault text so it fires only after the landing on a roof holds (Yoda Rule 8)
          this.pendingCleanVaults.push({ x: p.x + p.w * 0.5, y: p.y - 16, label: 'VAULT!' });
        } else if (this.state === 'jump' || this.state === 'fall' || this.state === 'bounce' || this.state === 'fast_drop') {
          this.squashX = 1.2;
          this.squashY = 0.82;
          this.state = this.stumbleTimer > 0 ? 'stumble' : 'run';
          callbacks.onDust?.(this.x + this.w * 0.5, p.y);
        }
        if (p.isVaultObstacle) {
          this._onVaultObstacle = true;
        }
        continue;
      }

      // Vault obstacle side collision -> stumble (never traps the player!)
      if (p.isVaultObstacle && !p.tripped) {
        const hitBody =
          this.x + this.w > p.x + 4 &&
          this.x < p.x + p.w - 4 &&
          this.y + this.h > p.y + 10 &&
          this.y < p.y + p.h;
        if (hitBody) {
          p.tripped = true;
          if (this.triggerStumble()) {
            callbacks.onStumble?.(p.x, p.y);
          }
        }
      }

      // Clean vault bonus is queued mid-air and awarded ONLY once the landing holds (Yoda Austin Ruling 3 / Rule 8)
      if (p.isVaultObstacle && !p.tripped && !p.vaultAwarded) {
        if (prevX <= p.x + p.w && this.x > p.x + p.w && this.y + this.h <= p.y + 8) {
          p.vaultAwarded = true;
          this.pendingCleanVaults.push({ x: p.x + p.w * 0.5, y: p.y - 16 });
        }
      }
    }

    // 9. MOVING PLATFORMS (scaffold)
    for (const m of level.movingPlatforms) {
      if (this.onGround && this.ridingPlatform !== m && prevBottom > m.y + 4) continue;
      const horizOverlap = this.x + this.w > m.x + 2 && this.x < m.x + m.w - 2;
      const landedTop =
        horizOverlap &&
        this.vy >= 0 &&
        prevBottom <= m.y + 22 &&
        this.y + this.h >= m.y;

      if (landedTop) {
        this.y = m.y - this.h;
        this.vy = 0;
        this.onGround = true;
        this.ridingPlatform = m;
        if (this.state !== 'run' && this.state !== 'stumble') {
          this.state = this.stumbleTimer > 0 ? 'stumble' : 'run';
          callbacks.onDust?.(this.x + this.w * 0.5, m.y);
        }
      }
    }

    // 9a. BLINKING NEON SIGN PLATFORMS (Tokyo): solid only while isOn === true
    if (level.neonSigns && level.neonSigns.length) {
      for (const s of level.neonSigns) {
        if (!s.isOn) continue;
        const horizOverlap = this.x + this.w > s.x + 2 && this.x < s.x + s.w - 2;
        const landedTop =
          horizOverlap &&
          this.vy >= 0 &&
          prevBottom <= s.y + 22 &&
          this.y + this.h >= s.y;
        if (landedTop) {
          this.y = s.y - this.h;
          this.vy = 0;
          this.onGround = true;
          if (this.state !== 'run' && this.state !== 'stumble') {
            this.state = this.stumbleTimer > 0 ? 'stumble' : 'run';
            callbacks.onDust?.(this.x + this.w * 0.5, s.y);
            callbacks.onSpark?.(this.x + this.w * 0.5, s.y, s.color || '#31e6ff');
          }
        }
      }
    }

    // 9b. TIMED BAT SWARM GATES (Austin): pass unharmed while open; closed gate is clearable by a plain tap (Yoda Austin Ruling 1)
    if (level.batSwarmGates && level.batSwarmGates.length) {
      for (const gate of level.batSwarmGates) {
        const overlapX = this.x + this.w > gate.x + 8 && this.x < gate.x + gate.w - 8;
        const effectiveTopY = Math.max(gate.y + 6, gate.y + gate.h - 72);
        const overlapY = this.y + this.h > effectiveTopY && this.y < gate.y + gate.h - 6;
        if (overlapX) {
          gate.crossing = true;
          if (!gate.isOpen && overlapY) {
            gate.hitDuringCrossing = true;
            if (simTime - gate.lastHitAt > 0.75) {
              gate.lastHitAt = simTime;
              if (this.triggerStumble()) {
                callbacks.onStumble?.(gate.x + gate.w * 0.5, gate.y + gate.h * 0.5);
              }
            }
          }
        } else if (gate.crossing && !overlapX) {
          if (!gate.cleared && !gate.hitDuringCrossing && this.x >= gate.x + gate.w - 8) {
            gate.cleared = true;
            this.chainCount += 1;
            callbacks.onCleanMove?.('SWARM CLEAR!', 'vault', gate.x + gate.w * 0.5, gate.y);
            callbacks.onSpark?.(gate.x + gate.w * 0.5, gate.y + gate.h * 0.5, '#5eead4');
          }
          gate.crossing = false;
          gate.hitDuringCrossing = false;
        }
      }
    }

    // 10. FAST-DROP ZONES (bonus when fast-dropping through)
    for (const z of level.fastDropZones) {
      if (z.awarded) continue;
      const inZone =
        this.x + this.w > z.x &&
        this.x < z.x + z.w + 90 &&
        this.y + this.h > z.y &&
        this.y < z.y + z.h + 80;
      if (inZone && this.state === 'fast_drop') {
        z.awarded = true;
        this.chainCount += 1;
        callbacks.onCleanMove?.('FAST DROP!', 'vault', this.x, this.y);
      }
    }

    // Award queued CLEAN VAULTs only when the player has landed cleanly on a roof/platform without stumbling
    if (this.pendingCleanVaults.length > 0) {
      if (this.stumbleTimer > 0) {
        this.pendingCleanVaults.length = 0;
      } else if (this.onGround && !this._onVaultObstacle) {
        const vaults = this.pendingCleanVaults.splice(0);
        for (const v of vaults) {
          this.chainCount += 1;
          callbacks.onCleanMove?.(v.label || 'CLEAN VAULT!', 'vault', v.x, v.y);
        }
      }
    }
    this._onVaultObstacle = false;

    // Airborne state updates
    if (!this.onGround) {
      if (this.state !== 'bounce' && this.state !== 'fast_drop') {
        this.state = this.vy < 0 ? 'jump' : 'fall';
      }
    } else if (this.stumbleTimer <= 0 && this.vaultTimer <= 0) {
      this.state = 'run';
    }

    // Pit fall check
    if (this.y > 785) {
      this.pendingCleanVaults.length = 0;
      this.state = 'caught';
      callbacks.onPitFall?.();
      return;
    }

    this.runCycle += dt * (this.vx / 24);
  }

  _hasSafeLandingBelow(level) {
    const cx = this.x + this.w * 0.5;
    const feetY = this.y + this.h;
    const g = level.meta?.gravity_px_s2 || 2400;
    const v0 = Math.max(1, PHYSICS.fastFallVelocity);
    const findSurfaceAt = (x) => {
      let best = null;
      const check = (sx, sy, sw) => {
        if (x >= sx && x <= sx + sw && sy >= feetY - 12) {
          if (!best || sy < best.y) best = { x: sx, y: sy, w: sw };
        }
      };
      for (const p of level.platforms || []) check(p.x, p.y, p.w);
      for (const m of level.movingPlatforms || []) check(m.x, m.y, m.w);
      for (const l of level.ledges || []) check(l.x, l.y, l.w);
      for (const bp of level.bouncePads || []) check(bp.x - 30, bp.y, bp.w + 60);
      for (const s of level.neonSigns || []) {
        if (s.isOn) check(s.x, s.y, s.w);
      }
      return best;
    };
    const under = findSurfaceAt(cx);
    if (!under) return false;
    const dy = Math.max(0, under.y - feetY);
    const dropTime = (-v0 + Math.sqrt(v0 * v0 + 2 * g * dy)) / g;
    const landX = cx + Math.max(0, this.vx) * dropTime;
    return Boolean(findSurfaceAt(landX));
  }
}
