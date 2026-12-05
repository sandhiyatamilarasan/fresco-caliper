# Fresco Caliper

**Live Demo:** https://sandhiyatamilarasan.github.io/fresco-caliper/

A 2D Renaissance workshop sorting and stealth strategy game built with vanilla HTML, CSS, and JavaScript on HTML5 Canvas.

## Description

High up on the scaffolding of a Renaissance dome workshop, glazed mosaic tiles roll out from the kiln along a timber conveyor beam. As the apprentice calibrator, you must adjust wet lime-plaster caliper gates so each tile drops into its matching target bin — before the plaster dries and locks, and without making too much noise near the patrolling sentries.

## How to Play

1. **Select a Gate:** Click or tap any caliper gate along the beam (or press `1`–`4`).
2. **Match Target Bins:** Adjust the selected gate's width range (`min–max mm`) to match the target range displayed above the bin underneath it.
   - **Correct bin:** `+10` points
   - **Wrong bin:** `-5` points
   - **Missed / Reject bin:** `-2` points
3. **Avoid the Sentries:** Sound-sensitive sentries patrol the central walkway. Adjusting a gate while a sentry is within its dashed hearing circle spikes the **Noise Meter**; adjusting while sentries are far away adds only a little noise. Noise slowly decays over time, and reaching **100%** ends the shift (*"The sentries heard you!"*).
4. **Keep Plaster Wet:** Levels 1 and 2 gates dry over **15 seconds**; press `R` (or tap **Re-wet**) to refresh a locked gate for **3 points** and extra noise. Level 3 cycles through a **9-second wet window** and a **4-second lock**; wait for a dry gate to cycle back rather than re-wetting it.
5. **Complete Level 1:** Survive the **90-second** shift. Completing a bin's 4-tile order rotates that bin to a fresh target range.
6. **Enter the Renaissance Dome Workshop (Level 2):** Sort all **8** mosaic parts into four narrower width ranges before the **90-second** timer expires. Wrongly sorted parts return to the kiln queue; correct parts stay sorted.
7. **Reach the exit:** Keep the plaster wet, stay quiet around both sentries, finish all four calibration orders, then click the glowing workshop arch before time expires.
8. **Unlock Level 3:** Winning Level 2 unlocks the Upper Dome briefing. Level 3 sends **12 edge-width parts** through four adjacent, narrower tolerances. The HUD previews the next two widths; each gate cycles through a **9-second wet window** and a **4-second locked interval**. The two faster sentries add more noise when they hear adjustments. Sort every part, keep noise below 100%, and click the exit before the 90-second timer expires.
9. **Unlock Level 4:** Winning Level 3 unlocks the Lantern Crown briefing. Level 4 sends **16 parts** through four exact-width gates (8–11 mm) at a faster pace. The wet/dry cycle, sentry patrols, and exit rules continue from Level 3.
10. **Unlock Level 5:** Winning Level 4 unlocks the final Master's Crown. Level 5 sends **20 parts** through the same four exact-width gates at a faster pace, with a **7-second wet window** and a **5-second locked interval**. Sort every part, keep noise below 100%, and click the exit to win the game.

For testing, press `4` on the title screen to start Level 4 directly, even while it is locked. During play, `4` still selects Gate 4.
The title screen's **Test Level 5** button starts Level 5 directly without unlocking it.

## Controls

| Action | Keyboard | Mouse / Touch |
| --- | --- | --- |
| Select Gate | `1` – `4` | Click/tap a gate on canvas or Gate pill |
| Adjust Min Width | `↑` / `↓` | On-screen `Min −` / `+` buttons |
| Adjust Max Width | `←` / `→` | On-screen `Max −` / `+` buttons |
| Re-wet Plaster | `R` | On-screen `💧 Re-wet (R)` button |

## Features

- Warm Renaissance fresco palette (terracotta, ochre, lime-plaster white, faded blue) rendered on a responsive 16:9 high-DPI HTML5 Canvas.
- Object-oriented architecture (`Game`, `Tile`, `Caliper`, `Bin`, `Sentry`, `NoiseMeter`) driven by `requestAnimationFrame` with delta time.
- Dynamic bin orders, drying plaster countdowns, proximity-based sentry acoustics, and synthesized Web Audio feedback with mute toggle.
- A finite Level 2 workshop with a distinct Renaissance dome scene, faster moving parts, four tighter width challenges, a second sentry, and a dedicated completion screen.
- An unlockable Level 3 master scaffold with edge-width mosaic queues, a two-part preview, automatic wet/dry gate cycles, louder sentry responses, and win/lose conditions.
- Persistent high score saved in `localStorage` (with safe fallback).
- Works on desktop laptops and mobile viewports with zero frameworks or build tools.

## Tech Stack

- **HTML5** (`index.html`)
- **CSS3** (`style.css`)
- **Vanilla JavaScript + HTML5 Canvas + Web Audio API** (`game.js`)

## How to Run Locally

1. Clone or download this repository.
2. Double-click `index.html` to open it directly in any modern web browser (no server or build step required).
   - Or serve locally with Python: `python -m http.server 8000` and open `http://localhost:8000`.
