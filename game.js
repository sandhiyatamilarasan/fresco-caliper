/* ============================================================================
 * Fresco Caliper — Vanilla JS + HTML5 Canvas
 * A Renaissance dome scaffold workshop sorting & stealth strategy game.
 *
 * Classes:
 *   - Tile: Mosaic tile moving along the scaffold conveyor beam.
 *   - Caliper: Adjustable width-range gate with drying lime plaster timer.
 *   - Bin: Target collection bin (or Reject bin) below the walkway.
 *   - Sentry: Sound-sensitive guard patrolling the central walkway.
 *   - NoiseMeter: Tracks workshop noise level, decay, and alert threshold.
 *   - Game: Main controller managing levels, loop, input, rendering, and HUD.
 * ============================================================================ */

"use strict";

// Logical canvas dimensions (16:9). Scaled crisply to any screen size.
const LOGICAL_WIDTH = 960;
const LOGICAL_HEIGHT = 540;

// Game constants
const MIN_TILE_MM = 8;
const MAX_TILE_MM = 20;
const LEVEL_DURATION = 90; // seconds per shift
const PLASTER_DRY_TIME = 15; // seconds before gate locks
const REWET_COST = 3; // points deducted when re-wetting a gate
const BEAM_Y = 148;
const WALKWAY_Y = 276;
const BIN_Y = 392;
const REJECT_X = 870;
const HIGH_SCORE_KEY = "fresco_caliper_high_score";
const LEVEL3_UNLOCK_KEY = "fresco_caliper_level3_unlocked";
const LEVEL4_UNLOCK_KEY = "fresco_caliper_level4_unlocked";
const LEVEL5_UNLOCK_KEY = "fresco_caliper_level5_unlocked";

// Warm Renaissance tile colors matching width tiers
const TILE_COLORS = [
  "#c45c3e", // terracotta
  "#d49b35", // ochre
  "#5d7a8c", // faded blue
  "#7b8f6a", // olive fresco
  "#9c524b"  // sienna
];

/**
 * Clamp a number between min and max.
 */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Return a random integer between min and max (inclusive).
 */
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Lightweight Web Audio synthesizer for workshop feedback (no external files).
 */
class SoundFX {
  constructor() {
    this.muted = false;
    this.ctx = null;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, duration, type = "triangle", volume = 0.08, endFreq = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  clink(loud) {
    this.playTone(loud ? 520 : 380, loud ? 0.14 : 0.08, "triangle", loud ? 0.12 : 0.06, loud ? 290 : 300);
  }

  splash() {
    this.playTone(260, 0.22, "sine", 0.1, 520);
  }

  sortGood() {
    this.playTone(523.25, 0.12, "sine", 0.08, 659.25);
  }

  sortBad() {
    this.playTone(190, 0.2, "sawtooth", 0.07, 130);
  }

  locked() {
    this.playTone(150, 0.09, "square", 0.05, 110);
  }

  alarm() {
    this.playTone(620, 0.35, "sawtooth", 0.12, 310);
  }
}

/* ============================================================================
 * Class: Tile
 * Represents a glazed mosaic tile traveling along the scaffold conveyor beam.
 * ============================================================================ */
class Tile {
  /**
   * @param {number} widthMm - Tile width in millimeters (8-20).
   * @param {number} speed - Horizontal travel speed in px/s.
   */
  constructor(widthMm, speed) {
    this.width = widthMm;
    this.speed = speed;
    this.x = 36;
    this.y = BEAM_Y - 22;
    this.size = 24 + (widthMm - MIN_TILE_MM) * 1.15; // Visual size scales slightly with mm
    this.color = TILE_COLORS[(widthMm - MIN_TILE_MM) % TILE_COLORS.length];

    // State machine: "moving" -> "falling" -> "done"
    this.state = "moving";
    this.targetBin = null;
    this.isRejectFall = false;
    this.vy = 0;
    this.rotation = 0;
    this.checkedGates = new Set(); // Ensures each gate only evaluates this tile once
  }

  /**
   * Move the tile along the beam or drop it toward its assigned bin.
   * @param {number} dt - Delta time in seconds.
   */
  update(dt) {
    if (this.state === "moving") {
      this.x += this.speed * dt;
      if (this.x >= REJECT_X) {
        this.state = "falling";
        this.isRejectFall = true;
        this.vy = 40;
      }
    } else if (this.state === "falling") {
      this.vy += 680 * dt; // Gravity acceleration
      this.y += this.vy * dt;
      if (this.isRejectFall) {
        this.rotation += 2.6 * dt;
      }
      if (this.y >= BIN_Y + 12) {
        this.state = "done";
      }
    }
  }

  /**
   * Draw the mosaic tile and its millimeter label.
   * @param {CanvasRenderingContext2D} ctx
   */
  draw(ctx) {
    if (this.state === "done") return;

    const half = this.size / 2;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);

    // Subtle drop shadow
    ctx.fillStyle = "rgba(42, 33, 27, 0.25)";
    ctx.fillRect(-half + 3, -half + 4, this.size, this.size);

    // Tile ceramic body
    ctx.fillStyle = this.color;
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-half, -half, this.size, this.size, 4);
    ctx.fill();
    ctx.stroke();

    // Inner mosaic bevel highlight
    ctx.strokeStyle = "rgba(244, 237, 224, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-half + 3, -half + 3, this.size - 6, this.size - 6);

    // Width label in mm
    ctx.fillStyle = "#f9f4eb";
    ctx.font = "bold 12px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${this.width}`, 0, 1);

    ctx.restore();
  }
}

/* ============================================================================
 * Class: Caliper
 * An adjustable width gate along the beam with wet/dry lime plaster state.
 * ============================================================================ */
class Caliper {
  /**
   * @param {number} index - Zero-based gate index.
   * @param {number} x - Horizontal center on the beam.
   * @param {number} minVal - Initial min range (mm).
   * @param {number} maxVal - Initial max range (mm).
   */
  constructor(index, x, minVal, maxVal, cyclicPlaster = false, plasterMax = 9, dryLockDuration = 4) {
    this.index = index;
    this.x = x;
    this.y = BEAM_Y;
    this.min = minVal;
    this.max = maxVal;
    this.width = 84;
    this.height = 70;

    this.cyclicPlaster = cyclicPlaster;
    this.dryLockDuration = dryLockDuration;
    this.lockTimer = 0;
    this.plasterMax = cyclicPlaster ? plasterMax : PLASTER_DRY_TIME;
    this.plasterTimer = this.plasterMax;
    this.isDry = false;

    // Visual pulse when a tile drops or gate locks
    this.flashTimer = 0;
  }

  /**
   * Check whether a tile width passes through this caliper gate.
   * @param {number} tileWidth
   * @returns {boolean}
   */
  matches(tileWidth) {
    return tileWidth >= this.min && tileWidth <= this.max;
  }

  /**
   * Update the drying plaster timer.
   * @param {number} dt
   */
  update(dt) {
    if (this.isDry && this.cyclicPlaster) {
      this.lockTimer = Math.max(0, this.lockTimer - dt);
      if (this.lockTimer <= 0) {
        this.isDry = false;
        this.plasterTimer = this.plasterMax;
        this.flashTimer = 0.35;
      }
    } else if (!this.isDry) {
      this.plasterTimer = Math.max(0, this.plasterTimer - dt);
      if (this.plasterTimer <= 0) {
        this.isDry = true;
        if (this.cyclicPlaster) this.lockTimer = this.dryLockDuration;
      }
    }
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }
  }

  /**
   * Re-wet the gate plaster so it becomes adjustable again.
   * @returns {boolean} True if plaster was actually refreshed.
   */
  rewet() {
    if (this.plasterTimer >= this.plasterMax - 0.5 && !this.isDry) {
      return false; // Already practically fresh
    }
    this.plasterTimer = this.plasterMax;
    this.isDry = false;
    this.flashTimer = 0.35;
    return true;
  }

  /**
   * Adjust min or max range if plaster is still wet.
   * @param {"min"|"max"} bound
   * @param {number} delta - +1 or -1
   * @returns {boolean} True if value changed.
   */
  adjust(bound, delta) {
    if (this.isDry) return false;

    if (bound === "min") {
      const next = clamp(this.min + delta, MIN_TILE_MM, this.max);
      if (next === this.min) return false;
      this.min = next;
      return true;
    }

    const next = clamp(this.max + delta, this.min, MAX_TILE_MM);
    if (next === this.max) return false;
    this.max = next;
    return true;
  }

  /**
   * Hit-test whether a canvas coordinate (px, py) clicked this gate.
   */
  containsPoint(px, py) {
    return (
      px >= this.x - this.width / 2 - 6 &&
      px <= this.x + this.width / 2 + 6 &&
      py >= this.y - 126 &&
      py <= this.y + 42
    );
  }

  /**
   * Draw vertical drop-chute guides behind the walkway and bin plaques.
   */
  drawChute(ctx) {
    ctx.save();
    ctx.strokeStyle = "rgba(92, 61, 40, 0.32)";
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(this.x - 16, this.y + 34);
    ctx.lineTo(this.x - 16, BIN_Y - 40);
    ctx.moveTo(this.x + 16, this.y + 34);
    ctx.lineTo(this.x + 16, BIN_Y - 40);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /**
   * Draw the caliper housing, plaster color state, progress bar, and range.
   */
  draw(ctx, isSelected) {
    const ratio = this.plasterTimer / this.plasterMax;
    const w = this.width;
    const topY = this.y - 116;

    ctx.save();

    // Brass mounting rod connecting upper plaque to the caliper jaws on the beam
    ctx.fillStyle = "#8a6226";
    ctx.fillRect(this.x - 3, topY + this.height, 6, 30);

    // Glowing selection border
    if (isSelected) {
      ctx.shadowColor = "rgba(236, 199, 116, 0.95)";
      ctx.shadowBlur = 18;
      ctx.strokeStyle = "#fff1a8";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(this.x - w / 2 - 5, topY - 5, w + 10, this.height + 10, 12);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#8c3920";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Plaster body color changes from wet lime-white -> amber warning -> dry cracked terracotta
    let bodyColor = "#e7efe9"; // wet lime plaster
    let borderColor = "#4f867a";
    if (this.isDry) {
      bodyColor = "#9e624d"; // hardened dry terracotta-stone
      borderColor = "#4a2318";
    } else if (ratio < 0.33) {
      bodyColor = "#ebd29b"; // drying warning ochre
      borderColor = "#a86819";
    }

    // Caliper gate plaque (positioned above the beam so tiles never cover the text)
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(this.x - w / 2, topY, w, this.height, 9);
    ctx.fill();
    ctx.stroke();

    // Gate number tag
    ctx.fillStyle = isSelected ? "#5d7a8c" : "#4a3020";
    ctx.beginPath();
    ctx.roundRect(this.x - 24, topY - 10, 48, 17, 6);
    ctx.fill();
    ctx.fillStyle = "#f4ede0";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`GATE ${this.index + 1}`, this.x, topY - 1);

    // Current range text
    ctx.fillStyle = this.isDry ? "#f9efe6" : "#2a211b";
    ctx.font = "bold 14px Georgia, serif";
    ctx.fillText(`${this.min}–${this.max} mm`, this.x, topY + 21);

    // Wet / Dry status label
    ctx.font = "bold 10px sans-serif";
    if (this.isDry) {
      ctx.fillStyle = "#ffe2cf";
      ctx.fillText(
        this.cyclicPlaster ? `LOCKED ${Math.ceil(this.lockTimer)}s` : "LOCKED (R)",
        this.x,
        topY + 38
      );
    } else if (ratio < 0.33) {
      ctx.fillStyle = "#8a420d";
      ctx.fillText(`DRYING ${Math.ceil(this.plasterTimer)}s`, this.x, topY + 38);
    } else {
      ctx.fillStyle = "#2d5f54";
      ctx.fillText(`WET ${Math.ceil(this.plasterTimer)}s`, this.x, topY + 38);
    }

    // Plaster wetness progress bar
    const barW = w - 16;
    const barH = 7;
    const barX = this.x - barW / 2;
    const barY = topY + 51;

    ctx.fillStyle = "rgba(42, 33, 27, 0.25)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();

    if (ratio > 0) {
      ctx.fillStyle = ratio < 0.33 ? "#d47922" : "#4f867a";
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * ratio, barH, 4);
      ctx.fill();
    }

    // Caliper brass jaws straddling the conveyor beam
    ctx.fillStyle = isSelected ? "#e0a943" : "#b88435";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 1.5;
    ctx.fillRect(this.x - 20, this.y - 10, 7, 42);
    ctx.strokeRect(this.x - 20, this.y - 10, 7, 42);
    ctx.fillRect(this.x + 13, this.y - 10, 7, 42);
    ctx.strokeRect(this.x + 13, this.y - 10, 7, 42);

    ctx.restore();
  }
}

/* ============================================================================
 * Class: Bin
 * Target collection bin (or Reject bin) that scores incoming tiles.
 * ============================================================================ */
class Bin {
  /**
   * @param {number} x - Horizontal center.
   * @param {number} targetMin - Required min tile width (mm).
   * @param {number} targetMax - Required max tile width (mm).
   * @param {boolean} isReject - True for the end-of-line reject bin.
   */
  constructor(x, targetMin, targetMax, isReject = false) {
    this.x = x;
    this.y = BIN_Y;
    this.width = isReject ? 92 : 112;
    this.height = 96;
    this.targetMin = targetMin;
    this.targetMax = targetMax;
    this.isReject = isReject;

    this.quota = 4; // Correct sorts before master mason rotates this bin's order
    this.progress = 0;
    this.pulseTimer = 0;
    this.lastOutcome = null; // "good" | "bad"
  }

  /**
   * Set a new target range for this bin and flash a visual highlight.
   */
  setTarget(minVal, maxVal) {
    this.targetMin = minVal;
    this.targetMax = maxVal;
    this.progress = 0;
    this.pulseTimer = 1.2;
  }

  /**
   * Evaluate whether a tile belongs in this bin.
   * @param {Tile} tile
   * @returns {{ points: number, correct: boolean, orderCompleted: boolean }}
   */
  receiveTile(tile) {
    if (this.isReject) {
      this.pulseTimer = 0.45;
      this.lastOutcome = "bad";
      return { points: -2, correct: false, orderCompleted: false };
    }

    const correct = tile.width >= this.targetMin && tile.width <= this.targetMax;
    this.pulseTimer = 0.5;
    this.lastOutcome = correct ? "good" : "bad";

    if (correct) {
      this.progress += 1;
      const orderCompleted = this.progress >= this.quota;
      return { points: 10, correct: true, orderCompleted };
    }

    return { points: -5, correct: false, orderCompleted: false };
  }

  update(dt) {
    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - dt);
    }
  }

  draw(ctx) {
    const left = this.x - this.width / 2;
    const top = this.y;

    ctx.save();

    // Required range plaque above the bin
    if (this.isReject) {
      ctx.fillStyle = "#7a3022";
      ctx.strokeStyle = "#2f1d12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(this.x - 42, top - 34, 84, 26, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f4ede0";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("REJECT (-2)", this.x, top - 21);
    } else {
      const highlight = this.pulseTimer > 0 && this.progress === 0;
      ctx.fillStyle = highlight ? "#ecc774" : "#f4ede0";
      ctx.strokeStyle = highlight ? "#b85233" : "#4a3020";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(this.x - 54, top - 38, 108, 30, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#2a211b";
      ctx.font = "bold 13px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${this.targetMin}–${this.targetMax} mm`, this.x, top - 23);
    }

    // Wooden crate / fresco bin body
    ctx.fillStyle = this.isReject ? "#5e2d24" : "#8c5c38";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(left, top, this.width, this.height, [4, 4, 10, 10]);
    ctx.fill();
    ctx.stroke();

    // Crate slats
    ctx.strokeStyle = "rgba(47, 29, 18, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + 6, top + 30);
    ctx.lineTo(left + this.width - 6, top + 30);
    ctx.moveTo(left + 6, top + 62);
    ctx.lineTo(left + this.width - 6, top + 62);
    ctx.stroke();

    // Order progress dots inside target bins
    if (!this.isReject) {
      ctx.fillStyle = "#f4ede0";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ORDER", this.x, top + 16);

      const spacing = 18;
      const startX = this.x - ((this.quota - 1) * spacing) / 2;
      for (let i = 0; i < this.quota; i++) {
        ctx.beginPath();
        ctx.arc(startX + i * spacing, top + 46, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = i < this.progress ? "#ecc774" : "rgba(42, 33, 27, 0.35)";
        ctx.fill();
        ctx.strokeStyle = "#2f1d12";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.fillStyle = "#f4ede0";
      ctx.font = "11px Georgia, serif";
      ctx.fillText("+10 / -5", this.x, top + 78);
    } else {
      ctx.fillStyle = "#f4ede0";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SCRAP", this.x, top + 48);
    }

    // Feedback flash ring
    if (this.pulseTimer > 0 && this.lastOutcome) {
      ctx.strokeStyle = this.lastOutcome === "good" ? "#7cd48e" : "#e05848";
      ctx.lineWidth = 3;
      ctx.globalAlpha = Math.min(1, this.pulseTimer * 1.5);
      ctx.strokeRect(left - 3, top - 3, this.width + 6, this.height + 6);
    }

    ctx.restore();
  }
}

/* ============================================================================
 * Class: Sentry
 * Sound-sensitive workshop guard patrolling the central scaffold walkway.
 * ============================================================================ */
class Sentry {
  /**
   * @param {number} x - Starting horizontal position.
   * @param {number} speed - Patrol speed (px/s), signed for initial direction.
   * @param {number} hearingRadius - Radius (px) where adjustments cause high noise.
   */
  constructor(x, speed, hearingRadius) {
    this.x = x;
    this.y = WALKWAY_Y;
    this.minX = 110;
    this.maxX = 780;
    this.speed = Math.abs(speed);
    this.direction = speed >= 0 ? 1 : -1;
    this.hearingRadius = hearingRadius;
    this.alertTimer = 0;
    this.walkPhase = Math.random() * Math.PI * 2;
  }

  update(dt) {
    this.x += this.speed * this.direction * dt;
    this.walkPhase += dt * 7;

    if (this.x >= this.maxX) {
      this.x = this.maxX;
      this.direction = -1;
    } else if (this.x <= this.minX) {
      this.x = this.minX;
      this.direction = 1;
    }

    if (this.alertTimer > 0) {
      this.alertTimer = Math.max(0, this.alertTimer - dt);
    }
  }

  /**
   * Compute Euclidean distance from this sentry to a caliper gate.
   */
  distanceToGate(gate) {
    const dx = this.x - gate.x;
    const dy = this.y - gate.y;
    return Math.hypot(dx, dy);
  }

  triggerAlert() {
    this.alertTimer = 0.9;
  }

  /**
   * Draw the sentry's acoustic hearing radius behind bins and gates.
   */
  drawHearingAura(ctx) {
    ctx.save();
    const isAlert = this.alertTimer > 0;
    ctx.beginPath();
    ctx.arc(this.x, this.y - 16, this.hearingRadius, 0, Math.PI * 2);
    ctx.fillStyle = isAlert ? "rgba(181, 48, 40, 0.13)" : "rgba(212, 155, 53, 0.08)";
    ctx.fill();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = isAlert ? "rgba(181, 48, 40, 0.55)" : "rgba(184, 82, 51, 0.32)";
    ctx.lineWidth = isAlert ? 2 : 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  draw(ctx) {
    ctx.save();

    const isAlert = this.alertTimer > 0;

    // Sentry figure walking along the plank
    const bob = Math.sin(this.walkPhase) * 2;
    ctx.translate(this.x, this.y + bob);

    // Shadow on walkway
    ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 8 - bob, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cloak / tunic
    ctx.fillStyle = "#8c3920";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-13, 6);
    ctx.lineTo(-9, -24);
    ctx.lineTo(9, -24);
    ctx.lineTo(13, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ochre sash
    ctx.fillStyle = "#d49b35";
    ctx.fillRect(-9, -14, 18, 5);

    // Head
    ctx.fillStyle = "#eccdb0";
    ctx.beginPath();
    ctx.arc(0, -32, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Renaissance guard beret/helmet
    ctx.fillStyle = "#486070";
    ctx.beginPath();
    ctx.ellipse(this.direction * 2, -39, 12, 5, this.direction * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes looking in patrol direction
    ctx.fillStyle = "#2a211b";
    ctx.beginPath();
    ctx.arc(this.direction * 4, -32, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Halberd / lantern staff
    const staffX = this.direction * 15;
    ctx.strokeStyle = "#3f291a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(staffX, 7);
    ctx.lineTo(staffX, -44);
    ctx.stroke();

    // Alert "!" bubble
    if (isAlert) {
      ctx.fillStyle = "#b53028";
      ctx.beginPath();
      ctx.arc(0, -56, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", 0, -56);
    }

    ctx.restore();
  }
}

/* ============================================================================
 * Class: NoiseMeter
 * Manages noise accumulation, slow decay over time, and alert detection.
 * ============================================================================ */
class NoiseMeter {
  constructor() {
    this.level = 0; // 0 to 100
    this.decayRate = 5.5; // Points per second
  }

  reset() {
    this.level = 0;
  }

  /**
   * Add noise to the meter and return whether it hit 100%.
   * @param {number} amount
   * @returns {boolean} True if noise reached 100%.
   */
  addNoise(amount) {
    this.level = clamp(this.level + amount, 0, 100);
    return this.level >= 100;
  }

  update(dt) {
    if (this.level > 0) {
      this.level = Math.max(0, this.level - this.decayRate * dt);
    }
  }
}

/* ============================================================================
 * Class: Game
 * Orchestrates levels, entities, input, animation loop, audio, and HUD.
 * ============================================================================ */
class Game {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");

    // HUD & overlay elements
    this.elScore = document.getElementById("hud-score");
    this.elHighScore = document.getElementById("hud-high-score");
    this.elLevel = document.getElementById("hud-level");
    this.elSubtitle = document.getElementById("hud-subtitle");
    this.elTime = document.getElementById("hud-time");
    this.elPartsLeft = document.getElementById("hud-parts-left");
    this.elQueuePreview = document.getElementById("queue-preview");
    this.elQueuePreviewValue = document.getElementById("queue-preview-value");
    this.elNoiseText = document.getElementById("hud-noise-text");
    this.elNoiseFill = document.getElementById("hud-noise-fill");
    this.elNoiseWrap = document.getElementById("noise-bar-wrap");
    this.elGateInfo = document.getElementById("hud-gate-info");

    this.screenStart = document.getElementById("screen-start");
    this.screenComplete = document.getElementById("screen-level-complete");
    this.screenLevel2Complete = document.getElementById("screen-level2-complete");
    this.screenLevel3Instructions = document.getElementById("screen-level3-instructions");
    this.screenLevel3Complete = document.getElementById("screen-level3-complete");
    this.screenLevel4Instructions = document.getElementById("screen-level4-instructions");
    this.screenLevel4Complete = document.getElementById("screen-level4-complete");
    this.screenLevel5Instructions = document.getElementById("screen-level5-instructions");
    this.screenFinalWin = document.getElementById("screen-final-win");
    this.screenGameOver = document.getElementById("screen-game-over");
    this.btnLevel3Unlocked = document.getElementById("btn-level3-unlocked");
    this.btnLevel4Unlocked = document.getElementById("btn-level4-unlocked");
    this.btnLevel5Unlocked = document.getElementById("btn-level5-unlocked");

    this.elGatePills = document.getElementById("gate-pills");
    this.elCtrlMin = document.getElementById("ctrl-min-val");
    this.elCtrlMax = document.getElementById("ctrl-max-val");
    this.btnSound = document.getElementById("btn-sound");
    this.btnPause = document.getElementById("btn-pause");
    this.btnHelp = document.getElementById("btn-help");
    this.helpDialog = document.getElementById("keyboard-help");
    this.helpPausedGame = false;

    // Core systems
    this.noiseMeter = new NoiseMeter();
    this.sfx = new SoundFX();

    // Game state
    this.state = "start"; // "start" | "playing" | "paused" | "levelComplete" | "level3Instructions" | "level4Instructions" | "level5Instructions" | "gameOver" | "finalWin"
    this.level = 1;
    this.score = 0;
    this.highScore = this.loadHighScore();
    this.level3Unlocked = this.loadLevel3Unlocked();
    this.level3InstructionsSource = "title";
    this.level4Unlocked = this.loadLevel4Unlocked();
    this.level4InstructionsSource = "title";
    this.level5Unlocked = this.loadLevel5Unlocked();
    this.level5InstructionsSource = "title";
    this.timeLeft = LEVEL_DURATION;
    this.sortedCount = 0;

    // Entities
    this.calipers = [];
    this.bins = [];
    this.rejectBin = null;
    this.sentries = [];
    this.tiles = [];
    this.floatingTexts = [];
    this.soundRipples = [];
    this.dustMotes = this.createDustMotes(26);

    // Timing & spawning
    this.selectedGateIndex = 0;
    this.spawnTimer = 0;
    this.spawnInterval = 3.0;
    this.tileSpeed = 62;
    this.beamScroll = 0;
    this.lastTimestamp = 0;
    this.level2PartQueue = [];
    this.level2TotalParts = 0;
    this.level2ExitReady = false;
    this.level2ExitTimer = 0;
    this.level3PartQueue = [];
    this.level3TotalParts = 0;
    this.level3ExitReady = false;
    this.level3ExitTimer = 0;
    this.level4PartQueue = [];
    this.level4TotalParts = 0;
    this.level4ExitReady = false;
    this.level4ExitTimer = 0;
    this.level5PartQueue = [];
    this.level5TotalParts = 0;
    this.level5ExitReady = false;
    this.level5ExitTimer = 0;

    this.setupHighDPICanvas();
    this.bindEvents();
    this.setupLevel(1, true);
    this.updateLevel3UnlockButton();
    this.updateLevel4UnlockButton();
    this.updateLevel5UnlockButton();
    this.updateHUD();

    requestAnimationFrame((ts) => this.loop(ts));
  }

  /**
   * Load high score safely from localStorage.
   */
  loadHighScore() {
    try {
      const saved = localStorage.getItem(HIGH_SCORE_KEY);
      const parsed = Number.parseInt(saved, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch (_err) {
      return 0;
    }
  }

  loadLevel3Unlocked() {
    try {
      return localStorage.getItem(LEVEL3_UNLOCK_KEY) === "true";
    } catch (_err) {
      return false;
    }
  }

  saveLevel3Unlock() {
    try {
      localStorage.setItem(LEVEL3_UNLOCK_KEY, "true");
    } catch (_err) {
      // Keep the current-session unlock if storage is unavailable.
    }
  }

  loadLevel4Unlocked() {
    try {
      return localStorage.getItem(LEVEL4_UNLOCK_KEY) === "true";
    } catch (_err) {
      return false;
    }
  }

  saveLevel4Unlock() {
    try {
      localStorage.setItem(LEVEL4_UNLOCK_KEY, "true");
    } catch (_err) {
      // Keep the current-session unlock if storage is unavailable.
    }
  }

  loadLevel5Unlocked() {
    try {
      return localStorage.getItem(LEVEL5_UNLOCK_KEY) === "true";
    } catch (_err) {
      return false;
    }
  }

  saveLevel5Unlock() {
    try {
      localStorage.setItem(LEVEL5_UNLOCK_KEY, "true");
    } catch (_err) {
      // Keep the current-session unlock if storage is unavailable.
    }
  }

  updateLevel3UnlockButton() {
    this.btnLevel3Unlocked.hidden = !this.level3Unlocked;
  }

  updateLevel4UnlockButton() {
    this.btnLevel4Unlocked.hidden = !this.level4Unlocked;
  }

  updateLevel5UnlockButton() {
    this.btnLevel5Unlocked.hidden = !this.level5Unlocked;
  }

  /**
   * Save high score safely to localStorage.
   */
  saveHighScore() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch (_err) {
        // Ignore storage errors (private mode or blocked storage)
      }
    }
  }

  createDustMotes(count) {
    const motes = [];
    for (let i = 0; i < count; i++) {
      motes.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        r: 1 + Math.random() * 1.8,
        vx: (Math.random() - 0.5) * 8,
        vy: -4 - Math.random() * 6,
        alpha: 0.15 + Math.random() * 0.25
      });
    }
    return motes;
  }

  /**
   * Scale backing canvas buffer for crisp rendering on Retina / mobile screens.
   */
  setupHighDPICanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = LOGICAL_WIDTH * dpr;
    this.canvas.height = LOGICAL_HEIGHT * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  bindEvents() {
    window.addEventListener("resize", () => this.setupHighDPICanvas());

    // Start / Restart / Next Level buttons
    document.getElementById("btn-start").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startNewGame();
    });
    document.getElementById("btn-restart").addEventListener("click", () => {
      this.sfx.ensureContext();
      if (this.level === 3) {
        this.startLevelThree(true, !this.level3Unlocked);
      } else if (this.level === 4) {
        this.startLevelFour(true, !this.level4Unlocked);
      } else if (this.level === 5) {
        this.startLevelFive(true, !this.level5Unlocked);
      } else {
        this.startNewGame();
      }
    });
    document.getElementById("btn-complete-restart").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startNewGame();
    });
    document.getElementById("btn-next-level").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startNextLevel();
    });
    document.getElementById("btn-level2-replay").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelTwo();
    });
    document.getElementById("btn-level2-title").addEventListener("click", () => {
      this.returnToTitle();
    });
    document.getElementById("btn-level3-next").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelThree();
    });
    this.btnLevel3Unlocked.addEventListener("click", () => {
      this.showLevel3Instructions("title");
    });
    this.btnLevel4Unlocked.addEventListener("click", () => {
      this.showLevel4Instructions("title");
    });
    this.btnLevel5Unlocked.addEventListener("click", () => {
      this.showLevel5Instructions("title");
    });
    document.getElementById("btn-test-level3").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelThree(true, true);
    });
    document.getElementById("btn-test-level4").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFour(true, true);
    });
    document.getElementById("btn-test-level5").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFive(true, true);
    });
    document.getElementById("btn-level3-start").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelThree();
    });
    document.getElementById("btn-level3-back").addEventListener("click", () => {
      this.backFromLevel3Instructions();
    });
    document.getElementById("btn-level3-replay").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelThree(true);
    });
    document.getElementById("btn-level3-title").addEventListener("click", () => {
      this.returnToTitle();
    });
    document.getElementById("btn-level4-next").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFour();
    });
    document.getElementById("btn-level4-back").addEventListener("click", () => {
      this.backFromLevel4Instructions();
    });
    document.getElementById("btn-level4-start").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFour();
    });
    document.getElementById("btn-level4-replay").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFour(true);
    });
    document.getElementById("btn-level4-title").addEventListener("click", () => {
      this.returnToTitle();
    });
    document.getElementById("btn-level5-next").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFive();
    });
    document.getElementById("btn-level5-back").addEventListener("click", () => {
      this.backFromLevel5Instructions();
    });
    document.getElementById("btn-level5-start").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFive();
    });
    document.getElementById("btn-final-win-replay").addEventListener("click", () => {
      this.sfx.ensureContext();
      this.startLevelFive(true);
    });
    document.getElementById("btn-final-win-title").addEventListener("click", () => {
      this.returnToTitle();
    });

    // Sound mute toggle
    this.btnSound.addEventListener("click", () => {
      this.sfx.muted = !this.sfx.muted;
      this.btnSound.textContent = this.sfx.muted ? "🔇" : "🔊";
    });
    this.btnHelp.addEventListener("click", () => {
      this.helpPausedGame = this.state === "playing";
      if (this.helpPausedGame) this.togglePause();
      this.helpDialog.showModal();
    });
    document.getElementById("btn-help-close").addEventListener("click", () => {
      this.helpDialog.close();
    });
    this.helpDialog.addEventListener("close", () => {
      if (this.helpPausedGame && this.state === "paused") this.togglePause();
      this.helpPausedGame = false;
    });

    // Canvas click / touch to select a gate
    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.state !== "playing") return;
      const rect = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
      const y = ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;

      if (
        (this.level === 2 || this.level === 3 || this.level === 4 || this.level === 5) &&
        x >= 890 &&
        y >= 315 &&
        y <= 450
      ) {
        const exitReady = this.level === 2
          ? this.level2ExitReady
          : this.level === 3
            ? this.level3ExitReady
            : this.level === 4
              ? this.level4ExitReady
              : this.level5ExitReady;
        if (exitReady) {
          if (this.level === 2) {
            this.triggerLevel2Complete();
          } else if (this.level === 3) {
            this.triggerLevel3Complete();
          } else if (this.level === 4) {
            this.triggerLevel4Complete();
          } else {
            this.triggerFinalWin();
          }
        } else {
          this.addFloatingText(921, 330, "SORT ALL MOSAICS FIRST", "#b85233");
        }
        return;
      }

      for (let i = 0; i < this.calipers.length; i++) {
        if (this.calipers[i].containsPoint(x, y)) {
          this.selectGate(i);
          break;
        }
      }
    });

    // Keyboard controls: Arrows adjust selected gate, R re-wets, 1-4 select gate
    window.addEventListener("keydown", (e) => {
      if (this.helpDialog.open) {
        if (e.key === "Escape") {
          e.preventDefault();
          this.helpDialog.close();
        }
        return;
      }
      if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        if (this.state === "playing" || this.state === "paused") {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }
      if (this.state !== "playing") return;

      if (e.key === "ArrowUp") {
        e.preventDefault();
        this.adjustSelectedGate("min", 1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        this.adjustSelectedGate("min", -1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        this.adjustSelectedGate("max", 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        this.adjustSelectedGate("max", -1);
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        this.rewetSelectedGate();
      } else if (e.key >= "1" && e.key <= "4") {
        const idx = Number.parseInt(e.key, 10) - 1;
        if (idx < this.calipers.length) {
          this.selectGate(idx);
        }
      }
    });

    // On-screen mobile/mouse adjustment buttons
    document.getElementById("btn-min-dec").addEventListener("click", () => this.adjustSelectedGate("min", -1));
    document.getElementById("btn-min-inc").addEventListener("click", () => this.adjustSelectedGate("min", 1));
    document.getElementById("btn-max-dec").addEventListener("click", () => this.adjustSelectedGate("max", -1));
    document.getElementById("btn-max-inc").addEventListener("click", () => this.adjustSelectedGate("max", 1));
    document.getElementById("btn-rewet").addEventListener("click", () => this.rewetSelectedGate());
    this.btnPause.addEventListener("click", () => this.togglePause());
  }

  togglePause() {
    if (this.state === "playing") {
      this.state = "paused";
    } else if (this.state === "paused") {
      this.state = "playing";
      this.lastTimestamp = performance.now();
    } else {
      return;
    }
    this.updateHUD();
  }

  startNewGame() {
    this.score = 0;
    this.sortedCount = 0;
    this.setupLevel(1, true);
    this.state = "playing";
    this.hideAllOverlays();
    this.spawnTile(); // Spawn an immediate first tile so gameplay feels responsive
    this.updateHUD();
  }

  startNextLevel() {
    this.startLevelTwo();
  }

  startLevelTwo() {
    this.score = this.level === 1 ? this.score : 0;
    this.sortedCount = 0;
    this.setupLevel(2, false);
    this.state = "playing";
    this.hideAllOverlays();
    this.spawnTile();
    this.updateHUD();
  }

  showLevel3Instructions(source) {
    if (!this.level3Unlocked) return;
    this.level3InstructionsSource = source;
    this.state = "level3Instructions";
    this.hideAllOverlays();
    this.screenLevel3Instructions.classList.remove("hidden");
  }

  backFromLevel3Instructions() {
    if (this.level3InstructionsSource === "level2Complete") {
      this.state = "levelComplete";
      this.screenLevel2Complete.classList.remove("hidden");
      return;
    }
    this.returnToTitle();
  }

  startLevelThree(resetScore = false, bypassUnlock = false) {
    if (!this.level3Unlocked && !bypassUnlock) return;
    if (resetScore) this.score = 0;
    this.sortedCount = 0;
    this.setupLevel(3, false);
    this.state = "playing";
    this.hideAllOverlays();
    this.spawnTile();
    this.updateHUD();
  }

  showLevel4Instructions(source) {
    if (!this.level4Unlocked) return;
    this.level4InstructionsSource = source;
    this.state = "level4Instructions";
    this.hideAllOverlays();
    this.screenLevel4Instructions.classList.remove("hidden");
  }

  backFromLevel4Instructions() {
    if (this.level4InstructionsSource === "level3Complete") {
      this.state = "levelComplete";
      this.screenLevel3Complete.classList.remove("hidden");
      return;
    }
    this.returnToTitle();
  }

  startLevelFour(resetScore = false, bypassUnlock = false) {
    if (!this.level4Unlocked && !bypassUnlock) return;
    if (resetScore) this.score = 0;
    this.sortedCount = 0;
    this.setupLevel(4, false);
    this.state = "playing";
    this.hideAllOverlays();
    this.spawnTile();
    this.updateHUD();
  }

  showLevel5Instructions(source) {
    if (!this.level5Unlocked) return;
    this.level5InstructionsSource = source;
    this.state = "level5Instructions";
    this.hideAllOverlays();
    this.screenLevel5Instructions.classList.remove("hidden");
  }

  backFromLevel5Instructions() {
    if (this.level5InstructionsSource === "level4Complete") {
      this.state = "levelComplete";
      this.screenLevel4Complete.classList.remove("hidden");
      return;
    }
    this.returnToTitle();
  }

  startLevelFive(resetScore = false, bypassUnlock = false) {
    if (!this.level5Unlocked && !bypassUnlock) return;
    if (resetScore) this.score = 0;
    this.sortedCount = 0;
    this.setupLevel(5, false);
    this.state = "playing";
    this.hideAllOverlays();
    this.spawnTile();
    this.updateHUD();
  }

  returnToTitle() {
    this.score = 0;
    this.sortedCount = 0;
    this.setupLevel(1, true);
    this.state = "start";
    this.hideAllOverlays();
    this.screenStart.classList.remove("hidden");
    this.updateHUD();
  }

  hideAllOverlays() {
    this.screenStart.classList.add("hidden");
    this.screenComplete.classList.add("hidden");
    this.screenLevel2Complete.classList.add("hidden");
    this.screenLevel3Instructions.classList.add("hidden");
    this.screenLevel3Complete.classList.add("hidden");
    this.screenLevel4Instructions.classList.add("hidden");
    this.screenLevel4Complete.classList.add("hidden");
    this.screenLevel5Instructions.classList.add("hidden");
    this.screenFinalWin.classList.add("hidden");
    this.screenGameOver.classList.add("hidden");
  }

  /**
   * Configure gates, bin target tolerances, sentries, and speeds for a level.
   */
  setupLevel(levelNum, resetNoise) {
    this.level = levelNum;
    this.elSubtitle.textContent =
      levelNum === 2
        ? "Renaissance Dome Workshop"
        : levelNum === 3
          ? "Upper Dome Master Scaffold"
          : levelNum === 4
            ? "Lantern Crown Precision Scaffold"
            : levelNum === 5
              ? "Master's Final Crown"
              : "Dome Scaffold Workshop";
    this.timeLeft = LEVEL_DURATION;
    if (resetNoise) {
      this.noiseMeter.reset();
    } else {
      // Carry a calmer baseline into the next level
      this.noiseMeter.level = Math.min(this.noiseMeter.level, 20);
    }

    this.tiles = [];
    this.floatingTexts = [];
    this.soundRipples = [];
    this.level2PartQueue = [];
    this.level2TotalParts = 0;
    this.level2ExitReady = false;
    this.level2ExitTimer = 0;
    this.level3PartQueue = [];
    this.level3TotalParts = 0;
    this.level3ExitReady = false;
    this.level3ExitTimer = 0;
    this.level4PartQueue = [];
    this.level4TotalParts = 0;
    this.level4ExitReady = false;
    this.level4ExitTimer = 0;
    this.level5PartQueue = [];
    this.level5TotalParts = 0;
    this.level5ExitReady = false;
    this.level5ExitTimer = 0;

    // Difficulty scaling by level
    const gateCount = levelNum === 1 ? 3 : 4;
    this.tileSpeed = Math.min(130, 62 + (levelNum - 1) * 14);
    this.spawnInterval = Math.max(1.75, 3.0 - (levelNum - 1) * 0.28);
    this.spawnTimer = 1.2;

    // Gate positions spaced cleanly across the scaffold beam
    const gateXPositions =
      gateCount === 3 ? [210, 440, 670] : [175, 345, 515, 685];

    const initialRanges = this.generateLevelRanges(levelNum, gateCount);

    this.calipers = [];
    this.bins = [];
    for (let i = 0; i < gateCount; i++) {
      const target = initialRanges[i];
      // Start calipers slightly off-target so the player must calibrate right away
      const startMin = levelNum === 3
        ? i % 2 === 0 ? target.min : target.min - 1
        : levelNum === 4 || levelNum === 5
          ? Math.max(MIN_TILE_MM, target.min - 1)
          : clamp(target.min + (i % 2 === 0 ? 1 : -1), MIN_TILE_MM, MAX_TILE_MM - 2);
      const startMax = levelNum === 3
        ? i % 2 === 0 ? target.max + 1 : target.max
        : levelNum === 4 || levelNum === 5
          ? Math.min(MAX_TILE_MM, target.max + 1)
          : clamp(target.max + (i % 2 === 0 ? -1 : 1), startMin + 1, MAX_TILE_MM);

      const plasterMax = levelNum === 5 ? 7 : 9;
      const dryLockDuration = levelNum === 5 ? 5 : 4;
      this.calipers.push(
        new Caliper(i, gateXPositions[i], startMin, startMax, levelNum >= 3, plasterMax, dryLockDuration)
      );
      const bin = new Bin(gateXPositions[i], target.min, target.max, false);
      if (levelNum === 2) bin.quota = 2;
      if (levelNum === 3) bin.quota = 3;
      if (levelNum === 4) bin.quota = 4;
      if (levelNum === 5) bin.quota = 5;
      this.bins.push(bin);
    }

    this.rejectBin = new Bin(REJECT_X, 0, 0, true);
    this.selectedGateIndex = 0;

    // Sentries: 1 in Level 1, 2 in Level 2+
    const baseSentrySpeed = 75 + (levelNum - 1) * 14;
    const hearingRadius = Math.min(195, 165 + (levelNum - 1) * 6);
    this.sentries = [new Sentry(260, baseSentrySpeed, hearingRadius)];
    if (levelNum >= 2) {
      this.sentries.push(new Sentry(640, -(baseSentrySpeed + 12), hearingRadius));
    }

    if (levelNum === 2) {
      for (let round = 0; round < 2; round++) {
        for (const bin of this.bins) {
          const width = round === 0 ? bin.targetMin : bin.targetMax;
          this.level2PartQueue.push(width);
        }
      }
      this.level2TotalParts = this.level2PartQueue.length;
    }

    if (levelNum === 3) {
      for (let round = 0; round < 3; round++) {
        for (let i = 0; i < this.bins.length; i++) {
          const bin = this.bins[i];
          this.level3PartQueue.push(
            (round + i) % 2 === 0 ? bin.targetMin : bin.targetMax
          );
        }
      }
      this.level3TotalParts = this.level3PartQueue.length;
    }

    if (levelNum === 4) {
      for (let round = 0; round < 4; round++) {
        for (const bin of this.bins) {
          this.level4PartQueue.push(bin.targetMin);
        }
      }
      this.level4TotalParts = this.level4PartQueue.length;
    }

    if (levelNum === 5) {
      for (let round = 0; round < 5; round++) {
        for (const bin of this.bins) {
          this.level5PartQueue.push(bin.targetMin);
        }
      }
      this.level5TotalParts = this.level5PartQueue.length;
    }

    this.rebuildGatePills();
  }

  /**
   * Create non-overlapping target width ranges that narrow on higher levels.
   */
  generateLevelRanges(levelNum, count) {
    if (levelNum === 1 && count === 3) {
      // Wide tolerances (4-5 mm spans)
      return [
        { min: 8, max: 12 },
        { min: 13, max: 16 },
        { min: 17, max: 20 }
      ];
    }
    if (levelNum === 2 && count === 4) {
      // Medium tolerances (3-4 mm spans)
      return [
        { min: 8, max: 10 },
        { min: 11, max: 13 },
        { min: 14, max: 16 },
        { min: 17, max: 20 }
      ];
    }
    if (levelNum === 3 && count === 4) {
      // Narrow adjacent ranges put the mosaic widths directly on calibration edges.
      return [
        { min: 8, max: 9 },
        { min: 10, max: 11 },
        { min: 12, max: 13 },
        { min: 14, max: 15 }
      ];
    }
    if (levelNum === 4 && count === 4) {
      return [
        { min: 8, max: 8 },
        { min: 9, max: 9 },
        { min: 10, max: 10 },
        { min: 11, max: 11 }
      ];
    }
    if (levelNum === 5 && count === 4) {
      return [
        { min: 8, max: 8 },
        { min: 9, max: 9 },
        { min: 10, max: 10 },
        { min: 11, max: 11 }
      ];
    }
    // Higher levels: Narrow tolerances (2-3 mm spans)
    return [
      { min: 8, max: 9 },
      { min: 11, max: 13 },
      { min: 15, max: 16 },
      { min: 18, max: 20 }
    ];
  }

  /**
   * Pick a fresh non-overlapping target range for a bin that completed its quota.
   */
  rotateBinOrder(binIndex) {
    const bin = this.bins[binIndex];
    const span = this.level === 1 ? 3 : this.level === 2 ? 2 : 1; // inclusive width - 1

    // Gather all widths currently claimed by other bins
    const used = new Set();
    for (let i = 0; i < this.bins.length; i++) {
      if (i === binIndex) continue;
      for (let w = this.bins[i].targetMin; w <= this.bins[i].targetMax; w++) {
        used.add(w);
      }
    }

    // Find valid non-overlapping candidate ranges different from the bin's current one
    const candidates = [];
    for (let start = MIN_TILE_MM; start <= MAX_TILE_MM - span; start++) {
      const end = start + span;
      if (start === bin.targetMin && end === bin.targetMax) continue;

      let overlaps = false;
      for (let w = start; w <= end; w++) {
        if (used.has(w)) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        candidates.push({ min: start, max: end });
      }
    }

    if (candidates.length > 0) {
      const chosen = candidates[randInt(0, candidates.length - 1)];
      bin.setTarget(chosen.min, chosen.max);
    } else {
      // Fallback: shift slightly while avoiding exact duplicate of current range
      const shiftedMin = clamp(
        bin.targetMin === MIN_TILE_MM ? bin.targetMin + 1 : bin.targetMin - 1,
        MIN_TILE_MM,
        MAX_TILE_MM - span
      );
      bin.setTarget(shiftedMin, shiftedMin + span);
    }

    this.addFloatingText(bin.x, bin.y - 46, "NEW ORDER!", "#d49b35");
  }

  rebuildGatePills() {
    this.elGatePills.innerHTML = "";
    this.calipers.forEach((gate, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gate-pill";
      btn.textContent = `Gate ${i + 1}`;
      btn.addEventListener("click", () => this.selectGate(i));
      this.elGatePills.appendChild(btn);
    });
  }

  selectGate(index) {
    if (index < 0 || index >= this.calipers.length) return;
    this.selectedGateIndex = index;
    this.updateHUD();
  }

  /**
   * Adjust selected gate's min or max value, generating noise based on sentry proximity.
   */
  adjustSelectedGate(bound, delta) {
    if (this.state !== "playing") return;
    const gate = this.calipers[this.selectedGateIndex];
    if (!gate) return;

    if (gate.isDry) {
      this.sfx.locked();
      this.addFloatingText(
        gate.x,
        gate.y + 54,
        gate.cyclicPlaster ? `LOCKED ${Math.ceil(gate.lockTimer)}s` : "LOCKED! Press R",
        "#b53028"
      );
      return;
    }

    const changed = gate.adjust(bound, delta);
    if (!changed) return;

    const nearSentry = this.level >= 3
      ? this.applyGateNoise(gate, 40, 8)
      : this.applyGateNoise(gate, 22, 5);
    this.sfx.clink(nearSentry);
    this.updateHUD();
  }

  /**
   * Re-wet the selected gate's plaster (costs points and makes extra noise).
   */
  rewetSelectedGate() {
    if (this.state !== "playing") return;
    const gate = this.calipers[this.selectedGateIndex];
    if (!gate) return;

    if (gate.isDry && gate.cyclicPlaster) {
      this.addFloatingText(gate.x, gate.y + 54, `LOCKED ${Math.ceil(gate.lockTimer)}s`, "#b53028");
      return;
    }

    const refreshed = gate.rewet();
    if (!refreshed) {
      this.addFloatingText(gate.x, gate.y + 54, "Already wet!", "#4f867a");
      return;
    }

    this.score -= REWET_COST;
    this.sfx.splash();
    this.addFloatingText(gate.x, gate.y + 54, `-${REWET_COST} Re-wet`, "#4f867a");
    if (this.level >= 3) {
      this.applyGateNoise(gate, 55, 16);
    } else {
      this.applyGateNoise(gate, 32, 12);
    }
    this.updateHUD();
  }

  /**
   * Add noise depending on whether any sentry is within hearing radius of the gate.
   * @returns {boolean} True if at least one sentry heard it loudly.
   */
  applyGateNoise(gate, loudAmount, quietAmount) {
    let heardClose = false;
    for (const sentry of this.sentries) {
      if (sentry.distanceToGate(gate) <= sentry.hearingRadius) {
        heardClose = true;
        sentry.triggerAlert();
      }
    }

    const amount = heardClose ? loudAmount : quietAmount;
    this.soundRipples.push({
      x: gate.x,
      y: gate.y,
      radius: 12,
      maxRadius: heardClose ? 150 : 65,
      alpha: heardClose ? 0.85 : 0.45,
      loud: heardClose
    });

    if (heardClose) {
      this.addFloatingText(gate.x, gate.y + 74, `+${amount}% NOISE!`, "#b53028");
    }

    const alarmed = this.noiseMeter.addNoise(amount);
    if (alarmed) {
      this.triggerGameOver("The sentries heard you!");
    }
    return heardClose;
  }

  /**
   * Spawn a mosaic tile (8-20 mm) from active bin targets so every tile is sortable.
   */
  spawnTile() {
    if (this.level === 2) {
      if (this.level2ExitReady || this.level2PartQueue.length === 0) return;
      this.tiles.push(new Tile(this.level2PartQueue.shift(), this.tileSpeed));
      return;
    }

    if (this.level === 3) {
      if (this.level3ExitReady || this.level3PartQueue.length === 0) return;
      this.tiles.push(new Tile(this.level3PartQueue.shift(), this.tileSpeed));
      return;
    }

    if (this.level === 4) {
      if (this.level4ExitReady || this.level4PartQueue.length === 0) return;
      this.tiles.push(new Tile(this.level4PartQueue.shift(), this.tileSpeed));
      return;
    }

    if (this.level === 5) {
      if (this.level5ExitReady || this.level5PartQueue.length === 0) return;
      this.tiles.push(new Tile(this.level5PartQueue.shift(), this.tileSpeed));
      return;
    }

    const validWidths = [];
    for (const bin of this.bins) {
      for (let w = bin.targetMin; w <= bin.targetMax; w++) {
        validWidths.push(w);
      }
    }
    const widthMm =
      validWidths.length > 0
        ? validWidths[randInt(0, validWidths.length - 1)]
        : randInt(MIN_TILE_MM, MAX_TILE_MM);

    this.tiles.push(new Tile(widthMm, this.tileSpeed));
  }

  addFloatingText(x, y, text, color, isScore = false) {
    this.floatingTexts.push({ x, y, text, color, life: 1.0, isScore });
  }

  triggerGameOver(message, isTimeout = false) {
    this.state = "gameOver";
    this.sfx.alarm();
    this.saveHighScore();
    this.updateHUD();

    const shiftTimeout = this.level >= 2 && isTimeout;
    document.getElementById("gameover-ornament").textContent =
      shiftTimeout ? "✦ SHIFT OVER ✦" : "✦ ALARM RAISED ✦";
    if (this.level === 2 && isTimeout) {
      document.getElementById("gameover-reason").textContent =
        "Sort every mosaic part and reach the exit before the 90-second shift ends.";
    } else if (this.level === 3 && isTimeout) {
      const unsortedParts = this.sortedCount < this.level3TotalParts;
      document.getElementById("gameover-reason").textContent = unsortedParts
        ? "The shift ended with mosaic parts still unsorted."
        : "Every part was sorted, but the master scaffold exit was not reached in time.";
    } else if (this.level === 4 && isTimeout) {
      const unsortedParts = this.sortedCount < this.level4TotalParts;
      document.getElementById("gameover-reason").textContent = unsortedParts
        ? "The shift ended with mosaic parts still unsorted."
        : "Every part was sorted, but the lantern crown exit was not reached in time.";
    } else if (this.level === 5 && isTimeout) {
      const unsortedParts = this.sortedCount < this.level5TotalParts;
      document.getElementById("gameover-reason").textContent = unsortedParts
        ? "The final shift ended with mosaic parts still unsorted."
        : "Every part was sorted, but the master's crown exit was not reached in time.";
    } else {
      document.getElementById("gameover-reason").textContent =
        "Noise reached 100% on the scaffold walkway.";
    }
    document.getElementById("gameover-title").textContent = message;
    document.getElementById("gameover-score").textContent = String(this.score);
    document.getElementById("gameover-high-score").textContent = String(this.highScore);
    document.getElementById("gameover-level").textContent = String(this.level);
    document.getElementById("btn-restart").textContent =
      this.level === 3
        ? "Retry Level 3"
        : this.level === 4
          ? "Retry Level 4"
          : this.level === 5
            ? "Retry Level 5"
            : "Restart Shift";
    this.screenGameOver.classList.remove("hidden");
  }

  triggerLevelComplete() {
    this.state = "levelComplete";
    this.sfx.sortGood();
    this.saveHighScore();
    this.updateHUD();

    document.getElementById("complete-summary").textContent =
      `Level ${this.level} complete! Next shift speeds up tiles and tightens tolerances.`;
    document.getElementById("complete-score").textContent = String(this.score);
    document.getElementById("complete-high-score").textContent = String(this.highScore);
    document.getElementById("complete-sorted").textContent = String(this.sortedCount);
    this.screenComplete.classList.remove("hidden");
  }

  triggerLevel2Complete() {
    this.state = "levelComplete";
    this.level3Unlocked = true;
    this.saveLevel3Unlock();
    this.updateLevel3UnlockButton();
    this.sfx.sortGood();
    this.saveHighScore();
    this.updateHUD();

    document.getElementById("level2-complete-score").textContent = String(this.score);
    document.getElementById("level2-complete-sorted").textContent =
      `${this.sortedCount}/${this.level2TotalParts}`;
    document.getElementById("level2-complete-time").textContent = `${Math.ceil(this.timeLeft)}s`;
    this.screenLevel2Complete.classList.remove("hidden");
  }

  triggerLevel3Complete() {
    this.state = "levelComplete";
    this.level4Unlocked = true;
    this.saveLevel4Unlock();
    this.updateLevel4UnlockButton();
    this.sfx.sortGood();
    this.saveHighScore();
    this.updateHUD();

    document.getElementById("level3-complete-score").textContent = String(this.score);
    document.getElementById("level3-complete-high-score").textContent = String(this.highScore);
    document.getElementById("level3-complete-sorted").textContent =
      `${this.sortedCount}/${this.level3TotalParts}`;
    this.screenLevel3Complete.classList.remove("hidden");
  }

  triggerLevel4Complete() {
    this.state = "levelComplete";
    this.level5Unlocked = true;
    this.saveLevel5Unlock();
    this.updateLevel5UnlockButton();
    this.sfx.sortGood();
    this.saveHighScore();
    this.updateHUD();

    document.getElementById("level4-complete-score").textContent = String(this.score);
    document.getElementById("level4-complete-high-score").textContent = String(this.highScore);
    document.getElementById("level4-complete-sorted").textContent =
      `${this.sortedCount}/${this.level4TotalParts}`;
    this.screenLevel4Complete.classList.remove("hidden");
  }

  triggerFinalWin() {
    this.state = "finalWin";
    this.sfx.sortGood();
    this.saveHighScore();
    this.updateHUD();

    document.getElementById("final-win-score").textContent = String(this.score);
    document.getElementById("final-win-high-score").textContent = String(this.highScore);
    document.getElementById("final-win-sorted").textContent =
      `${this.sortedCount}/${this.level5TotalParts}`;
    this.screenFinalWin.classList.remove("hidden");
  }

  /**
   * Main animation frame loop using delta time.
   */
  loop(timestamp) {
    if (!this.lastTimestamp) this.lastTimestamp = timestamp;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    // Clamp dt so tab switching does not cause huge jumps
    const dt = Math.min(rawDt, 0.05);

    if (this.state !== "paused") {
      this.updateAmbient(dt);
    }
    if (this.state === "playing") {
      this.updatePlaying(dt);
    }
    this.draw();

    requestAnimationFrame((ts) => this.loop(ts));
  }

  updateAmbient(dt) {
    for (const mote of this.dustMotes) {
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      if (mote.y < 0) {
        mote.y = LOGICAL_HEIGHT;
        mote.x = Math.random() * LOGICAL_WIDTH;
      }
      if (mote.x < 0) mote.x = LOGICAL_WIDTH;
      if (mote.x > LOGICAL_WIDTH) mote.x = 0;
    }
  }

  updatePlaying(dt) {
    // Level countdown
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      if (this.level === 2) {
        this.triggerGameOver("The workshop timer expired before every mosaic was sorted.", true);
      } else if (this.level === 3) {
        const unsortedParts = this.sortedCount < this.level3TotalParts;
        this.triggerGameOver(
          unsortedParts ? "Unsorted mosaics remain on the scaffold." : "The master exit was not reached in time.",
          true
        );
      } else if (this.level === 4) {
        const unsortedParts = this.sortedCount < this.level4TotalParts;
        this.triggerGameOver(
          unsortedParts ? "Unsorted mosaics remain on the scaffold." : "The lantern crown exit was not reached in time.",
          true
        );
      } else if (this.level === 5) {
        const unsortedParts = this.sortedCount < this.level5TotalParts;
        this.triggerGameOver(
          unsortedParts ? "Unsorted mosaics remain on the scaffold." : "The final crown exit was not reached in time.",
          true
        );
      } else {
        this.triggerLevelComplete();
      }
      return;
    }

    if (this.level === 2 && this.level2ExitReady) {
      this.level2ExitTimer += dt;
      return;
    }
    if (this.level === 3 && this.level3ExitReady) {
      this.level3ExitTimer += dt;
      this.updateHUD();
      return;
    }
    if (this.level === 4 && this.level4ExitReady) {
      this.level4ExitTimer += dt;
      this.updateHUD();
      return;
    }
    if (this.level === 5 && this.level5ExitReady) {
      this.level5ExitTimer += dt;
      this.updateHUD();
      return;
    }

    // Conveyor roller animation & tile spawning
    this.beamScroll = (this.beamScroll + this.tileSpeed * dt) % 36;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTile();
      this.spawnTimer = this.spawnInterval;
    }

    // Update calipers, bins, sentries, and noise meter
    for (const gate of this.calipers) gate.update(dt);
    for (const bin of this.bins) bin.update(dt);
    this.rejectBin.update(dt);
    for (const sentry of this.sentries) sentry.update(dt);
    this.noiseMeter.update(dt);

    // Update tiles and check caliper gate collisions
    for (const tile of this.tiles) {
      tile.update(dt);

      if (tile.state === "moving") {
        for (let i = 0; i < this.calipers.length; i++) {
          const gate = this.calipers[i];
          if (!tile.checkedGates.has(i) && tile.x >= gate.x - 4) {
            tile.checkedGates.add(i);
            if (gate.matches(tile.width)) {
              tile.state = "falling";
              tile.x = gate.x;
              tile.vy = 60;
              tile.targetBin = this.bins[i];
              gate.flashTimer = 0.25;
              break;
            }
          }
        }
      } else if (tile.state === "done") {
        const destination = tile.isRejectFall ? this.rejectBin : tile.targetBin;
        if (destination) {
          const result = destination.receiveTile(tile);
          this.score += result.points;
          this.addFloatingText(
            destination.x,
            destination.y - 54,
            `${result.points > 0 ? "+" : ""}${result.points}`,
            result.correct ? "#4f867a" : "#b53028",
            true
          );
          if (result.correct) {
            this.sortedCount += 1;
            this.sfx.sortGood();
            if (this.level === 2 && this.sortedCount >= this.level2TotalParts) {
              this.level2ExitReady = true;
              this.level2ExitTimer = 0;
              this.addFloatingText(910, 330, "CLICK THE EXIT!", "#d49b35");
            } else if (this.level === 3 && this.sortedCount >= this.level3TotalParts) {
              this.level3ExitReady = true;
              this.level3ExitTimer = 0;
              this.addFloatingText(910, 330, "CLICK THE EXIT!", "#d49b35");
            } else if (this.level === 4 && this.sortedCount >= this.level4TotalParts) {
              this.level4ExitReady = true;
              this.level4ExitTimer = 0;
              this.addFloatingText(910, 330, "CLICK THE EXIT!", "#d49b35");
            } else if (this.level === 5 && this.sortedCount >= this.level5TotalParts) {
              this.level5ExitReady = true;
              this.level5ExitTimer = 0;
              this.addFloatingText(910, 330, "CLICK THE EXIT!", "#d49b35");
            } else if (this.level === 1 && result.orderCompleted) {
              const binIdx = this.bins.indexOf(destination);
              if (binIdx !== -1) {
                this.rotateBinOrder(binIdx);
              }
            }
          } else {
            this.sfx.sortBad();
            if (this.level === 2) {
              this.level2PartQueue.push(tile.width);
            } else if (this.level === 3) {
              this.level3PartQueue.push(tile.width);
            } else if (this.level === 4) {
              this.level4PartQueue.push(tile.width);
            } else if (this.level === 5) {
              this.level5PartQueue.push(tile.width);
            }
          }
          this.saveHighScore();
        }
        tile.scored = true;
      }
    }

    // Remove finished tiles
    this.tiles = this.tiles.filter((t) => !t.scored);

    // Update floating score popups & noise ripples
    for (const ft of this.floatingTexts) {
      ft.y -= 34 * dt;
      ft.life -= 0.9 * dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

    for (const rp of this.soundRipples) {
      rp.radius += 190 * dt;
      rp.alpha -= 1.4 * dt;
    }
    this.soundRipples = this.soundRipples.filter((rp) => rp.alpha > 0 && rp.radius < rp.maxRadius);

    this.updateHUD();
  }

  /**
   * Sync HTML HUD elements and mobile control buttons with current state.
   */
  updateHUD() {
    this.elScore.textContent = String(this.score);
    this.elHighScore.textContent = String(this.highScore);
    this.elLevel.textContent = String(this.level);
    this.elTime.textContent = `${Math.ceil(this.timeLeft)}s`;
    this.elTime.classList.toggle("timer-warning", this.timeLeft <= 10);
    const partsLeft =
      this.level === 2
        ? Math.max(0, this.level2TotalParts - this.sortedCount)
        : this.level === 3
          ? Math.max(0, this.level3TotalParts - this.sortedCount)
          : this.level === 4
            ? Math.max(0, this.level4TotalParts - this.sortedCount)
            : this.level === 5
              ? Math.max(0, this.level5TotalParts - this.sortedCount)
              : this.tiles.length;
    this.elPartsLeft.textContent = String(partsLeft);

    const paused = this.state === "paused";
    const canUseControls = this.state === "playing";
    if (this.btnPause) {
      this.btnPause.textContent = paused ? "▶ Resume" : "⏸ Pause";
      this.btnPause.setAttribute("aria-label", paused ? "Resume game" : "Pause game");
      this.btnPause.setAttribute("aria-pressed", String(paused));
      this.btnPause.disabled = this.state !== "playing" && !paused;
    }
    this.elGatePills.querySelectorAll("button").forEach((button) => {
      button.disabled = !canUseControls;
    });
    ["btn-min-dec", "btn-min-inc", "btn-max-dec", "btn-max-inc", "btn-rewet"].forEach((id) => {
      const button = document.getElementById(id);
      if (button) button.disabled = !canUseControls;
    });

    const noisePct = Math.round(this.noiseMeter.level);
    this.elNoiseText.textContent = `${noisePct}%`;
    this.elNoiseFill.style.width = `${noisePct}%`;
    this.elNoiseFill.classList.toggle("noise-medium", this.noiseMeter.level > 50 && this.noiseMeter.level <= 80);
    this.elNoiseFill.classList.toggle("noise-high", this.noiseMeter.level > 80);
    this.elNoiseWrap.setAttribute("aria-valuenow", String(noisePct));

    this.elQueuePreview.hidden = this.level !== 3 && this.level !== 4 && this.level !== 5;
    if (this.level === 3 || this.level === 4 || this.level === 5) {
      const queue = this.level === 3
        ? this.level3PartQueue
        : this.level === 4
          ? this.level4PartQueue
          : this.level5PartQueue;
      const exitReady = this.level === 3
        ? this.level3ExitReady
        : this.level === 4
          ? this.level4ExitReady
          : this.level5ExitReady;
      const nextParts = queue.slice(0, 2).map((width) => `${width} mm`);
      this.elQueuePreviewValue.textContent = exitReady
        ? "Exit open"
        : nextParts.length > 0
          ? nextParts.join(" · ")
          : "Parts in transit";
    }

    const gate = this.calipers[this.selectedGateIndex];
    if (gate) {
      const status = gate.isDry
        ? gate.cyclicPlaster
          ? `${Math.ceil(gate.lockTimer)}s lock`
          : "LOCKED"
        : `${Math.ceil(gate.plasterTimer)}s`;
      this.elGateInfo.textContent = `G${gate.index + 1}: ${gate.min}–${gate.max}mm (${status})`;
      this.elCtrlMin.textContent = `${gate.min}`;
      this.elCtrlMax.textContent = `${gate.max}`;
    }

    const pills = this.elGatePills.querySelectorAll(".gate-pill");
    pills.forEach((pill, i) => {
      pill.classList.toggle("active", i === this.selectedGateIndex);
      if (this.calipers[i]) {
        pill.classList.toggle("locked", this.calipers[i].isDry);
      }
    });
  }

  /**
   * Draw the entire Renaissance workshop scene onto the canvas.
   */
  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    this.drawWorkshopBackground(ctx);
    for (const gate of this.calipers) gate.drawChute(ctx);
    for (const sentry of this.sentries) sentry.drawHearingAura(ctx);
    this.drawConveyorBeam(ctx);
    this.drawWalkway(ctx);

    // Bins behind/below walkway
    for (const bin of this.bins) bin.draw(ctx);
    this.rejectBin.draw(ctx);

    // Caliper gates along the beam
    this.calipers.forEach((gate, i) => gate.draw(ctx, i === this.selectedGateIndex));

    // Sound ripples
    for (const rp of this.soundRipples) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
      ctx.strokeStyle = rp.loud
        ? `rgba(181, 48, 40, ${rp.alpha})`
        : `rgba(212, 155, 53, ${rp.alpha})`;
      ctx.lineWidth = rp.loud ? 3 : 2;
      ctx.stroke();
      ctx.restore();
    }

    // Moving and falling mosaic tiles
    for (const tile of this.tiles) tile.draw(ctx);

    // Patrolling sentries on central walkway
    for (const sentry of this.sentries) sentry.draw(ctx);

    // Floating feedback popups
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = `bold ${ft.isScore ? 13 : 15}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#f9f4eb";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // Dust motes
    for (const mote of this.dustMotes) {
      ctx.fillStyle = `rgba(255, 248, 232, ${mote.alpha})`;
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.level === 2 || this.level === 3 || this.level === 4 || this.level === 5) {
      this.drawWorkshopExit(ctx);
    }

    if (this.state === "paused") {
      ctx.save();
      ctx.fillStyle = "rgba(35, 25, 19, 0.72)";
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f4ede0";
      ctx.font = "bold 38px Georgia, serif";
      ctx.fillText("WORKSHOP PAUSED", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 18);
      ctx.fillStyle = "#ecc774";
      ctx.font = "bold 17px sans-serif";
      ctx.fillText("Press P, Escape, or Resume to continue", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 28);
      ctx.restore();
    }
  }

  drawWorkshopBackground(ctx) {
    if (this.level === 2 || this.level === 3 || this.level === 4 || this.level === 5) {
      this.drawDomeWorkshopBackground(ctx);
      return;
    }

    // Lime-plaster wall gradient
    const wallGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    wallGrad.addColorStop(0, "#f2e7d3");
    wallGrad.addColorStop(0.55, "#e6d6bc");
    wallGrad.addColorStop(1, "#cbb594");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Painted dome fresco archway (faded celestial blue + ochre rib)
    ctx.save();
    ctx.fillStyle = "#6c8797";
    ctx.beginPath();
    ctx.ellipse(LOGICAL_WIDTH / 2, 120, 420, 140, 0, Math.PI, 0);
    ctx.fill();

    ctx.strokeStyle = "#d49b35";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(LOGICAL_WIDTH / 2, 120, 420, 140, 0, Math.PI, 0);
    ctx.stroke();

    // Subtle fresco stars inside the dome sky
    ctx.fillStyle = "rgba(244, 237, 224, 0.45)";
    const stars = [
      [250, 42], [350, 26], [480, 18], [610, 28], [715, 48], [410, 56], [560, 52]
    ];
    for (const [sx, sy] of stars) {
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Vertical timber scaffold poles
    const poles = [64, 898];
    for (const px of poles) {
      ctx.fillStyle = "#5c3d28";
      ctx.fillRect(px - 10, 0, 20, LOGICAL_HEIGHT);
      ctx.strokeStyle = "#2f1d12";
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 10, 0, 20, LOGICAL_HEIGHT);
    }

    // Floor stone ledge
    ctx.fillStyle = "#9c856b";
    ctx.fillRect(0, 492, LOGICAL_WIDTH, 48);
    ctx.strokeStyle = "#5c3d28";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 492);
    ctx.lineTo(LOGICAL_WIDTH, 492);
    ctx.stroke();
  }

  drawDomeWorkshopBackground(ctx) {
    const wallGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    wallGrad.addColorStop(0, "#e6d6bc");
    wallGrad.addColorStop(0.52, "#d4bd9b");
    wallGrad.addColorStop(1, "#b99b73");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // The dome's painted vault and its gilded ribs.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(480, 108, 390, 175, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = "#526f7c";
    ctx.fill();
    ctx.strokeStyle = "#d49b35";
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.strokeStyle = "rgba(236, 199, 116, 0.72)";
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      for (let rib = 1; rib <= 3; rib++) {
        ctx.beginPath();
        ctx.moveTo(480, -45);
        ctx.quadraticCurveTo(480 + side * rib * 72, 30, 480 + side * rib * 116, 180);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.ellipse(480, 108, 205, 91, 0, Math.PI, 0);
    ctx.stroke();

    const rosetteCenters = [[310, 54], [410, 22], [550, 22], [650, 54]];
    for (const [x, y] of rosetteCenters) {
      ctx.fillStyle = "#ecc774";
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(244, 237, 224, 0.8)";
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Marble pilasters framing the elevated workshop.
    for (const x of [72, 888]) {
      ctx.fillStyle = "#8b6748";
      ctx.fillRect(x - 15, 42, 30, 450);
      ctx.fillStyle = "#e5d4b8";
      ctx.fillRect(x - 10, 48, 20, 438);
      ctx.strokeStyle = "#755336";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 15, 42, 30, 450);
      ctx.fillStyle = "#d49b35";
      ctx.fillRect(x - 23, 45, 46, 9);
      ctx.fillRect(x - 20, 480, 40, 10);
    }

    // Painted side panels with mosaic medallions.
    for (const x of [150, 810]) {
      ctx.fillStyle = "rgba(244, 237, 224, 0.38)";
      ctx.beginPath();
      ctx.roundRect(x - 28, 54, 56, 88, 26);
      ctx.fill();
      ctx.strokeStyle = "rgba(140, 57, 32, 0.55)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#b85233";
      ctx.beginPath();
      ctx.arc(x, 102, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ecc774";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Stone floor and inlaid geometric tiles.
    ctx.fillStyle = "#8e795f";
    ctx.fillRect(0, 492, LOGICAL_WIDTH, 48);
    ctx.strokeStyle = "#59432f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 492);
    ctx.lineTo(LOGICAL_WIDTH, 492);
    ctx.stroke();
    ctx.strokeStyle = "rgba(244, 237, 224, 0.35)";
    ctx.lineWidth = 1;
    for (let x = 35; x < LOGICAL_WIDTH; x += 70) {
      ctx.beginPath();
      ctx.moveTo(x, 493);
      ctx.lineTo(x + 24, 540);
      ctx.stroke();
    }
  }

  drawWorkshopExit(ctx) {
    const exitReady = this.level === 2
      ? this.level2ExitReady
      : this.level === 3
        ? this.level3ExitReady
        : this.level === 4
          ? this.level4ExitReady
          : this.level5ExitReady;
    const exitTimer = this.level === 2
      ? this.level2ExitTimer
      : this.level === 3
        ? this.level3ExitTimer
        : this.level === 4
          ? this.level4ExitTimer
          : this.level5ExitTimer;
    const glow = exitReady ? 0.42 + Math.sin(exitTimer * 8) * 0.16 : 0.08;
    ctx.save();
    ctx.fillStyle = `rgba(236, 199, 116, ${glow})`;
    ctx.beginPath();
    ctx.ellipse(921, 363, 33, 75, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5b3b27";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(895, 420);
    ctx.lineTo(895, 352);
    ctx.arc(921, 352, 26, Math.PI, 0);
    ctx.lineTo(947, 420);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = exitReady ? "#ecc774" : "#8a6c45";
    ctx.beginPath();
    ctx.moveTo(902, 417);
    ctx.lineTo(902, 354);
    ctx.arc(921, 354, 19, Math.PI, 0);
    ctx.lineTo(940, 417);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f4ede0";
    ctx.font = "bold 10px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(exitReady ? "EXIT" : "SEALED", 921, 385);
    ctx.restore();
  }

  drawConveyorBeam(ctx) {
    // Tile spawn chute on the left
    ctx.fillStyle = "#8c3920";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(10, BEAM_Y - 58, 58, 72, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f4ede0";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("KILN", 39, BEAM_Y - 38);

    // Main horizontal timber conveyor beam
    ctx.fillStyle = "#6e482e";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 2.5;
    ctx.fillRect(40, BEAM_Y, REJECT_X - 40, 22);
    ctx.strokeRect(40, BEAM_Y, REJECT_X - 40, 22);

    // Moving wooden rollers along the beam
    ctx.fillStyle = "#d49b35";
    for (let x = 58 + this.beamScroll; x < REJECT_X - 10; x += 36) {
      ctx.beginPath();
      ctx.arc(x, BEAM_Y + 11, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawWalkway(ctx) {
    // Central wooden catwalk for patrolling sentries
    ctx.fillStyle = "#563823";
    ctx.strokeStyle = "#2f1d12";
    ctx.lineWidth = 2;
    ctx.fillRect(80, WALKWAY_Y + 6, 735, 16);
    ctx.strokeRect(80, WALKWAY_Y + 6, 735, 16);

    // Rope handrail posts
    ctx.strokeStyle = "rgba(92, 61, 40, 0.55)";
    ctx.lineWidth = 2;
    for (let x = 110; x <= 790; x += 170) {
      ctx.beginPath();
      ctx.moveTo(x, WALKWAY_Y + 6);
      ctx.lineTo(x, WALKWAY_Y - 14);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(110, WALKWAY_Y - 12);
    ctx.lineTo(790, WALKWAY_Y - 12);
    ctx.stroke();
  }
}

// Initialize the game once the DOM is ready
window.addEventListener("DOMContentLoaded", () => {
  new Game();
});
