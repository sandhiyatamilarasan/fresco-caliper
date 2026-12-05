(function (global) {
  'use strict';

  const STORAGE_KEY = 'fresco_caliper_muted';
  let ctx = null;
  let muted = false;

  try {
    muted = localStorage.getItem(STORAGE_KEY) === '1';
  } catch (e) {
    muted = false;
  }

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
      } catch (e) {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const FrescoAudio = {
    isMuted() {
      return muted;
    },
    setMuted(next) {
      muted = Boolean(next);
      try {
        localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch (e) {
        // Ignore storage errors in restricted environments
      }
      return muted;
    },
    toggleMute() {
      return this.setMuted(!muted);
    },
    click(coarse) {
      tone(coarse ? 210 : 420, coarse ? 0.07 : 0.04, coarse ? 'triangle' : 'sine', coarse ? 0.09 : 0.05);
    },
    contact() {
      tone(580, 0.08, 'triangle', 0.07);
    },
    sortOk(streak) {
      const base = 440 + Math.min(streak || 0, 8) * 30;
      tone(base, 0.11, 'sine', 0.08, 0);
      tone(base * 1.25, 0.14, 'triangle', 0.07, 0.06);
    },
    sortBad() {
      tone(175, 0.16, 'sawtooth', 0.08, 0);
      tone(130, 0.2, 'sawtooth', 0.07, 0.08);
    },
    alert() {
      tone(680, 0.12, 'square', 0.09, 0);
      tone(520, 0.16, 'square', 0.09, 0.12);
    },
    plaster() {
      tone(320, 0.12, 'sine', 0.05, 0);
      tone(480, 0.14, 'sine', 0.04, 0.05);
    },
    levelClear() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        tone(f, 0.18, 'triangle', 0.08, idx * 0.08);
      });
    },
    gameOver() {
      [330, 293.66, 246.94, 196].forEach((f, idx) => {
        tone(f, 0.22, 'sawtooth', 0.06, idx * 0.1);
      });
    }
  };

  global.FrescoAudio = FrescoAudio;
})(window);
