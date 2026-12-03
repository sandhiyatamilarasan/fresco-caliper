(function (global) {
  'use strict';

  const NOMINAL_WIDTHS = [40, 60, 80];

  const PART_MATERIALS = [
    { name: 'Terracotta Tile', fill: '#c9825b', grain: '#9b5839' },
    { name: 'Travertine Block', fill: '#d9c7a0', grain: '#b09a72' },
    { name: 'Carrara Marble', fill: '#dedad2', grain: '#b6b0a6' }
  ];

  const DIFFICULTY_MODES = {
    apprentice: {
      label: 'Apprentice',
      speedScale: 0.8,
      noiseLimitBonus: 12,
      tolBonus: 1,
      timeScale: 1.25,
      scoreMult: 0.85
    },
    master: {
      label: 'Master',
      speedScale: 1.0,
      noiseLimitBonus: 0,
      tolBonus: 0,
      timeScale: 1.0,
      scoreMult: 1.0
    },
    maestro: {
      label: 'Maestro',
      speedScale: 1.22,
      noiseLimitBonus: -8,
      tolBonus: 0,
      timeScale: 0.85,
      scoreMult: 1.35
    }
  };

  // n = parts to sort, tol = bin tolerance, sp = sentry speed (px/s),
  // lim = noise limit, dry = plaster dry time (s), time = level countdown (s)
  const LEVELS = [
    { name: 'Scaffold Base', n: 6, tol: 6, sp: 70, lim: 70, dry: 9, time: 75 },
    { name: 'Lower Ribs', n: 8, tol: 5, sp: 90, lim: 62, dry: 8, time: 80 },
    { name: 'Arch Keystones', n: 10, tol: 4, sp: 110, lim: 55, dry: 7, time: 85 },
    { name: 'Oculus Ring', n: 12, tol: 3, sp: 130, lim: 48, dry: 6, time: 90 },
    { name: 'Lantern Cornice', n: 14, tol: 2, sp: 150, lim: 42, dry: 5, time: 95 },
    { name: 'Fresco Plastering', n: 15, tol: 2, sp: 165, lim: 38, dry: 4.5, time: 95 },
    { name: 'Cupola Crown', n: 16, tol: 2, sp: 180, lim: 35, dry: 4.2, time: 95 },
    { name: "Master's Inspection", n: 18, tol: 1, sp: 195, lim: 32, dry: 4.0, time: 100 }
  ];

  global.FRESCO_CONFIG = {
    NOMINAL_WIDTHS,
    PART_MATERIALS,
    DIFFICULTY_MODES,
    LEVELS
  };
})(window);
