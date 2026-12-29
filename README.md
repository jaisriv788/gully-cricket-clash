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

**v2 — true 3D broadcast presentation.** The game now renders a real-time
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

### Batting — shot direction + timing
Play your shot as the ball reaches you. Timing is everything.

| Shot | Keyboard | Mobile |
| --- | --- | --- |
| Off side (cut / cover drive) | `←` or `A` | Tap **Off side** or swipe left |
| Straight drive | `↑`, `W` or `Space` | Tap **Straight**, swipe up, or tap the pitch |
| Leg side (pull / sweep / flick) | `→` or `D` | Tap **Leg side** or swipe right |
| Defend | `↓` or `S` | Tap **Defend** or swipe down |
| Leave | `L` | Tap **Leave** |
| Loft (hit over the top) | Hold `Shift` + shot | Hold **LOFT** + tap a shot |

A landing marker shows where the ball will pitch (it fades as the ball
arrives) and a shrinking ring shows exactly when it reaches you — swing as
it closes. You get timing feedback after every shot (Perfect / Good /
Early / Late). Match the shot to the delivery: drive full balls, pull or
cut short balls, sweep spin, dig out yorkers, leave wide balls. Lofting
raises your six chance — and your chance of being caught in the deep.

### Bowling — line, length, delivery
Pick a **line** (wide off → wide leg), a **length** (yorker / full / good /
short) and a **delivery** (⚡ fast, 🎯 yorker, ⬆ bouncer, 🌀 spin), with an
optional **🐢 slower ball** (`F`), then bowl. During the run-up a
**release meter** appears: press `Space` or tap **RELEASE** with the needle
in the green for a perfect, quicker, harder-to-hit ball. A poor release is
a loose ball and raises the no-ball risk.
Keyboard: `1–5` for line, `Q W E R` for length, `F` slower ball, `Space`
to bowl and `Space` again to release.
Yorkers and bouncers are hard to hit; spin is slower but turns; the slower
ball punishes batsmen who swing early. Bowl too wide and it's a wide;
overstep and it's a no-ball with a free hit next ball.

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
