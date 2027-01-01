# Gully Cricket Clash 🏏

A free, browser-based cricket game. Bat and bowl against the computer, a
friend on the same device, or a friend anywhere in the world with a room
code. **No sign-up, no backend, no database, no build step** — just static
files you can host anywhere (GitHub Pages, Netlify, Vercel, any web server).
All players, teams' players and wording are original and generic; the
layout evokes the mobile-cricket genre only.

**Match flow:** setup → **toss** → **pitch report** → **batting order** →
match → innings break (scorecard) → result (scorecard + wagon wheel).
Refreshing mid-flow restores the exact screen (sessionStorage only);
closing the tab deletes everything. No localStorage, no cookies.

## Play

Open `index.html` from a web server (or the deployed GitHub Pages link) and
pick a mode:

- **Vs Computer** — AI tosses, bats, bowls variations, picks shot modes and
  sets fields (Easy / Normal / Hard).
- **Same Device** — two players, pass-and-play. Cover screens hide the
  bowler's aim, variation and field.
- **Online Room Code** — one player creates a room and shares the 5-letter
  code (or invite link); the other joins from any device. Host-authoritative
  peer-to-peer: toss call/choice, batting order, variation, power, shot
  mode and joystick crease movement all sync, with timeouts so a silent
  player never stalls the game.

Setup: 8 country teams (jersey colours, generic fictional XIs with roles,
batting/bowling ratings and hand), **format presets 2 / 5 / 10 / 20 overs**
or custom overs & wickets, and toss (default) or a chosen side to bat first.

**Toss:** call Heads/Tails, coin flips, winner chooses Bat/Bowl first.
Vs Computer the AI decides for its side; Same Device Player 1 calls, then
pass to the winner; Online the guest calls, the host flips, the winner
chooses (timeouts default call=heads, choice=bat).
**Pitch report:** pitch type, weather, par score and what it means.
**Batting order:** both XIs shown; reorder yours with ▲▼, then confirm
(online: each reorders their own XI, both must confirm, host starts).

## Controls (v5, graphics v6)

Landscape-first match layout: **virtual joystick bottom-left**,
**Defence / Stroke / Loft** buttons bottom-right, **timing strip** across
the top, **score strip** along the bottom (both teams, striker &
non-striker runs/balls, bowler figures, target/RRR, ball speed, over
chips), **field diagram** in the corner. Portrait plays with an adapted
layout plus an optional rotate hint that never blocks. Tap **📖 How to
Play** in game for the full guide with shot/field/variation tables.

### Batting — joystick + mode buttons + swipe

- **Joystick:** push **◀ ▶** to move in the crease (across opens
  flick/sweep but exposes the stumps; backing away opens cut/drive).
  Push **▲ = FRONT** footwork, **▼ = BACK** footwork — stays selected
  until pushed the other way or double-tap joystick for auto.
  FRONT/BACK chips do the same. PC: **A/D** crease, hold **W** front /
  **S** back.
- **Shot modes — tap selects, swipe plays:** tap **Defence**, **Stroke**
  or **Loft** (highlighted), then **swipe on the pitch** in one of 8
  directions. Defence = dead-bat block (any direction). Stroke = along
  the ground (power from swipe speed/length). Loft = over the top.
  8 swipe directions × FRONT/BACK = 16 shot combos (cover drive, cut,
  pull, hook, sweep, reverse sweep, dig out, late cut…). Timing is
  strict: swipe as the ball arrives; the timing strip then shows
  EARLY / PERFECT / LATE.
- **Instant defend:** **double-tap or hold the Defence button** while the
  ball is live. A single tap only selects Defence mode.
- **Tap on the pitch = leave.** Press & hold on the pitch, or a short
  downward swipe, = defensive block.
- **PC:** arrows = 8-way shot (diagonals = two arrows) · **E** select
  Defence (double-tap/hold E while ball live = instant defend) ·
  **Space** Stroke straight · **Shift** select Loft (hold Shift + arrow
  also lofts) · **L** leave · **1/2/3** select Defence/Stroke/Loft.

### Bowling — joystick aim, variation wheel, power meter

- **Aim:** bowling **joystick**, drag on the pitch, drag the aim inset, or
  Line/Length chips. PC: WASD/arrows, 1–5 line, 6–9 length.
- **Variation wheel:** pick from the **pace** group (stock, in/outswing,
  cutters, slower ball, yorker, bouncer…) and **spin** group (off-spin,
  leg-spin, googly…) before bowling; description shown. PC: **Q** cycles
  variations, **F** toggles slower ball.
- **Power meter (tap-timing):** tap **BOWL** (or swipe up / Space) to run
  in; tap **RELEASE** / Space to lock the needle — left = gentle &
  accurate, green sweet zone = pace + accuracy, far right = maximum pace
  but spray/no-ball risk. Variation + power + aim sync online and are
  validated by the host.
- **Field:** preset selector between balls (PC **G** cycles); corner field
  diagram shows gaps. Six presets: Attacking, Balanced, Defensive, Death
  Overs, Spin Trap, Pace & Bounce.

### Running, fielding, scorecard, replays

- Ball into a gap: **RUN! / STAY** (PC **R/T**, swipe up = run) — push too
  hard and you're **run out**. Fielding: drag to chase (PC arrows/WASD),
  **THROW** (Space), **DIVE** (V / double-tap).
- **🧾 live scorecard** any time: batting & bowling figures, extras, fall
  of wickets, both innings; auto-shown at break and result.
  **📊 wagon wheel + pitch map** during play, break and result.
- Commentary ticker names players/shots/variations. Boundaries, wickets
  and run outs get a slow-motion **replay** (tap/key/SKIP to skip).
- **C** / 🎥 camera: Broadcast → Batting → Wide. 3D broadcast scene
  (Three.js) with automatic 2D canvas fallback — same game either way.

## Graphics (v6)

The 3D night stadium uses **procedural instancing** (crowd, seats, grass
tufts, flags, floodlight bulbs, ad boards, confetti — thousands of
instances in a handful of draws), **PBR materials** with canvas-generated
albedo/roughness/normal maps and PMREM environment lighting, **planar
reflection** on the polished pitch strip, **emissive lighting** (LED
boards/ribbon, floodlights, big screen, LED bails), **volumetric fog**
(FogExp2 + floodlight shafts + ground haze + dust motes), and **motion
blur with colour grading** (velocity blur, ACES, lift/gamma/gain split
tone, vignette, grain, FXAA-lite). Menu **Graphics: Auto / High / Medium /
Low** — Auto picks a tier for the device and steps down if FPS drops;
Low renders direct with no post/reflection for weak phones. The choice
lives in sessionStorage only, like everything else.

## Tech

Static HTML/CSS/JS, no build step. `js/state.js` rules (pure, Node-testable),
`js/game.js` screens/input/AI/online protocol, `js/render.js` 2D fallback,
`js/scene3d.js` + `js/render3d.js` 3D scene, `js/audio.js` synthesized
sound, `js/network.js` PeerJS room-code transport (signalling only, then
direct browser-to-browser). State lives in **sessionStorage only**:
refresh-safe, gone when the tab closes.

## Tests

```sh
node --check js/game.js
node tests/state.test.js
npm --prefix tests install   # jsdom, once
node tests/ui-protocol.test.js
```
