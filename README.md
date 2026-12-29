# Gully Cricket Clash 🏏

A free, browser-based cricket game. Bat and bowl against the computer, a
friend on the same device, or a friend anywhere in the world with a room
code. **No sign-up, no backend, no database, no build step** — just static
files you can host anywhere (GitHub Pages, Netlify, Vercel, any web server).

## Play

Open `index.html` from a web server (or the deployed GitHub Pages link) and
pick a mode:

- **Vs Computer** — quick match against the AI (Easy / Normal / Hard).
- **Same Device** — two players, pass-and-play. A cover screen hides the
  bowler's delivery choice from the batsman.
- **Online Room Code** — one player creates a room and shares the 5-letter
  code (or the invite link); the other joins from any device.

Match setup: 8 country teams with their jersey colours (generic players —
no real names or likenesses), 1 / 2 / 5 overs or a custom number of overs
and wickets (default 2 overs, 3 wickets), and a choice of who bats first
or a coin toss.

**v3 — classic cricket-game controls.** Crease movement (A/D), footwork + 8-way shot combos (cover drive, sweep, reverse sweep, cut, pull, hook…), a free bowler aim marker for ball placement, six field settings with a field map, and a full in-game How to Play guide. **v2 — true 3D broadcast presentation.** The game now renders a real-time
3D stadium (Three.js): perspective pitch, tiered stands with an animated
crowd, floodlights, sightscreens, ad boards and a big screen. Players are
jointed 3D athletes with a full bowler run-up and delivery stride, batsman
trigger movement, backlift and distinct swings (straight/cover drive, cut,
pull/hook, sweep, block, leave), keeper takes and dives, fielder chases,
pickups and throws, batsmen running between the wickets, and umpire
signals. A damped broadcast camera pushes in during the run-up, tracks the
ball, and pans with it to the boundary. If Three.js or WebGL is
unavailable, the game automatically falls back to the original 2D canvas
renderer — it never breaks.

## Controls

Tap **📖 How to Play** on the menu (or **?** during a match) for the full
in-game guide with these same tables.

### Batting — crease movement, footwork, shot combos, timing

Classic cricket-game controls: move in the crease, choose your footwork,
then press a direction as the ball reaches you. That press is your timing.

- **Move in the crease:** hold **A / D** (or hold **◀ ▶**) before and during
  the run-up. Moving **across to the off side (A)** opens the leg-side
  flick and sweep but exposes your stumps if you miss a straight ball.
  **Backing away to leg (D)** opens the off-side cut and drive.
- **Footwork:** hold **W** = front foot (drive full balls), hold **S** =
  back foot (pull/cut short balls). No footwork key = auto footwork.
  On mobile, FRONT/BACK are toggles.
- **Shot direction:** arrow keys, 8 directions — diagonals are two arrows
  together (e.g. `↑+←`). **Space** = casual straight shot. Mobile: 8-way
  shot pad, or swipe on the pitch.
- **Modifiers:** hold **Shift / LOFT** to hit over the top (more sixes,
  more catches), hold **E / DEFEND** to block, **L / LEAVE** to leave.

| Shot | PC keys | Touch | Best against |
| --- | --- | --- | --- |
| Straight drive | `W + ↑` | FRONT + ↑ | Full or good length, straight |
| Cover drive | `W + ↖ (↑+←)` | FRONT + ↖ | Full, outside off stump |
| Square drive | `W + ←` | FRONT + ← | Full and wide outside off |
| On drive | `W + ↗ (↑+→)` | FRONT + ↗ | Full, on leg stump |
| Flick to midwicket | `W + →` | FRONT + → | Full or good, on the pads |
| Sweep | `W + ↘ (↓+→)` | FRONT + ↘ | Spin, good length, leg side |
| Reverse sweep | `W + ↙ (↓+←)` | FRONT + ↙ | Spin only — very risky! |
| Dig out | `W + ↓` | FRONT + ↓ | Yorker at your toes |
| Cut | `S + ←` | BACK + ← | Short and wide outside off |
| Back-foot punch | `S + ↖ (↑+←)` | BACK + ↖ | Short of a length, off side |
| Pull | `S + →` | BACK + → | Short, leg side / body line |
| Hook | `S + ↗ (↑+→)` | BACK + ↗ | Bouncer at head height |
| Fine-leg glance | `S + ↘ (↓+→)` | BACK + ↘ | Good length, down the leg side |
| Late cut / guide to third man | `S + ↓` | BACK + ↓ | Good length, just outside off |
| Straight punch | `S + ↑` | BACK + ↑ | Short of a length, straight |
| Back-foot sweep | `S + ↙ (↓+←)` | BACK + ↙ | Spin, dragging it from off — risky |
| Defensive block | Hold `E` (+ arrow) | Hold DEFEND | Good length / yorker you must survive |
| Leave | `L` | LEAVE | Wide balls outside off stump |
| Loft (modifier) | Hold `Shift` + shot | Hold LOFT + shot | Full balls / spin in the slot — six or out! |
| Move in crease | Hold `A` / `D` | Hold ◀ ▶ | Across (A) to flick/sweep · back away (D) to cut/drive |

Auto footwork (no W/S): arrow alone plays the sensible shot for that
direction — ↑ straight drive, ↖ cover drive, ← cut (short) / square drive
(full), → pull (short) / flick (full), ↘ sweep vs spin, ↓ defend.

A landing marker shows where the ball will pitch (it fades as the ball
arrives) and a shrinking ring shows exactly when it reaches you. You get
named timing feedback after every shot ("Cover drive · Perfect timing!").

### Bowling — ball placement is in your hands

- **Aim marker:** drag the ring on the **pitch pad** (or drag on the pitch
  itself) to place the ball anywhere — wide outside off to down leg,
  yorker to bouncer. Arrow keys / WASD nudge it. Line (`1–5`) and length
  (`6–9`) buttons are quick presets that move the marker.
- **Delivery:** ⚡ fast · 🎯 yorker · ⬆ bouncer · 🌀 spin, plus **F / 🐢**
  slower ball.
- **Release meter:** press **Space / BOWL** to run in, then
  **Space / RELEASE** with the needle in the green. Perfect release = the
  ball lands on your marker, quicker. Poor release = it sprays off target
  and may be a no-ball.
- Set the batsman up: bouncer then full, wide yorkers at the death, spin
  into a trap field. Bowl too wide and it's a wide; overstep and it's a
  no-ball with a free hit next ball.

### Field settings

As bowler, pick a field before the match and change it between balls
(**G** cycles on PC). Fielders jog to their spots and the mini-map shows
the gaps. Shots into a gap score more; shots at a fielder are dots or
catches. Lofting over a close infield works — lofting to a boundary
rider doesn't.

| Field | What it does | Use it when |
| --- | --- | --- |
| ⚔️ Attacking | Slips, gully and close catchers. More wickets, more gaps to score through. | New batsman, defending a small target, early overs |
| ⚖️ Balanced | A slip and a ring of infielders with boundary cover behind square. | Default field for most of the match |
| 🛡️ Defensive | Boundary riders everywhere. Stops fours, gives away easy singles. | Batsman is set and scoring freely, protecting a big total |
| 🕸️ Spin Trap | Close catchers round the bat for spin: slip, leg slip, short leg, silly point. | Bowling spin, batsman sweeping or padding up |
| 🚀 Pace & Bounce | Deep square leg and fine leg for the pull/hook, third man for the cut. | Bouncers and short-pitched pace bowling |
| 💀 Death Overs | Straight boundaries protected, deep cover and midwicket back for the big shots. | Final overs, wide yorkers, batsman swinging hard |

### Camera
Press `C` or the 🎥 button to cycle **Broadcast** (behind the bowler,
tracks the ball), **Batting** (behind the batsman) and **Wide** views.

Scoring: 0/1/2/3/4/6, wickets (bowled, caught, LBW), wides, no-balls and
free hits, innings break with a target, result screen and rematch.

## How online play works (no backend)

Online mode is **peer-to-peer** using [PeerJS](https://peerjs.com/)
(WebRTC). The free PeerJS cloud service only *introduces* the two browsers
to each other (the signalling handshake); after that, all game data flows
directly from one player's browser to the other's. There is no game server,
nothing is stored anywhere, and the host player's browser acts as the
referee (authoritative match state).

Notes:

- Both players must keep their tab open during the match. If the host
  closes the tab, the match ends.
- If either player refreshes, the game automatically reconnects to the
  same room and resumes from the start of the current ball.
- On some very strict office/college networks a direct peer-to-peer
  connection can fail (there is no relay server). Normal home Wi-Fi and
  mobile data work fine.

## Saving: refresh-safe, deleted on tab close

Match state is kept in **`sessionStorage`** only:

- **Refresh the tab** → the match is restored (score, overs, wickets,
  teams, mode, room code, your role), resuming at the start of the
  current ball.
- **Close the tab or the browser** → the browser deletes
  `sessionStorage`, and the match is gone completely.

No `localStorage`, no cookies, no database, no analytics, no accounts.

## Deploy on GitHub Pages

1. Create a GitHub repository (e.g. `gully-cricket-clash`) and push these
   files to the `main` branch.
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**,
   branch **`main`**, folder **`/ (root)`**, and save.
4. After a minute your game is live at
   `https://<your-username>.github.io/gully-cricket-clash/`.

That's it — there is no build step. The included `.nojekyll` file tells
GitHub Pages to serve the files exactly as they are. The same folder also
works on Netlify, Vercel, Cloudflare Pages, or any static host.

To run it locally, serve the folder with any static server, e.g.:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` directly as a `file://` page also works for the
offline modes in the 2D fallback renderer; the 3D scene and online mode
need the page served over http/https, e.g. GitHub Pages or Netlify.)

## Tech

- Plain HTML + CSS + JavaScript. No build tools.
- **3D rendering with Three.js 0.160.0** (pinned, loaded via an import map
  from CDN): procedural stadium, jointed players with IK limbs and
  phase-based animation, broadcast camera system, soft shadows, capped
  pixel ratio for mobile performance. If Three.js/WebGL fails to load, the
  original high-DPI Canvas 2D renderer takes over automatically.
- All sound (bat crack, crowd, stumps) is synthesized with WebAudio —
  no audio files. Mute button in the top corner.
- External dependencies: Three.js (3D scene) and PeerJS 1.5.4 (online-mode
  connection handshake), both from CDN. Offline modes work without PeerJS,
  and everything works in 2D without Three.js.

## Project structure

```
index.html        Page shell: canvases + all screens/controls + import map
css/styles.css    Layout, panels, HUD, touch controls (responsive)
js/state.js       Teams, match state, ball-outcome rules, AI, sessionStorage
js/scene3d.js     Three.js 3D scene: stadium, players, camera, animation
js/render3d.js    Three.js loader with automatic 2D fallback
js/render.js      Canvas 2D fallback renderer
js/audio.js       WebAudio-synthesized sound effects
js/network.js     PeerJS peer-to-peer transport (room codes, reconnect)
js/game.js        Controller: screens, turns, input, online protocol
tests/            Node tests (rules, 3D scene construction, UI/protocol)
netlify.toml      Netlify static hosting config (publish repo root)
.nojekyll         Serve files as-is on GitHub Pages
```
