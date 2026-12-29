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

## Controls

### Batting — shot direction + timing
Play your shot as the ball reaches you. Timing is everything.

| Shot | Keyboard | Mobile |
| --- | --- | --- |
| Off side | `←` or `A` | Tap **Off side** or swipe left |
| Straight | `↑`, `W` or `Space` | Tap **Straight**, swipe up, or tap the pitch |
| Leg side | `→` or `D` | Tap **Leg side** or swipe right |
| Defend | `↓` or `S` | Tap **Defend** or swipe down |

A shrinking ring shows exactly when the ball arrives — swing as it closes.
Match the shot to the line: leg-side balls go to leg, wide off-side balls
go through the covers. Perfect timing + the right direction = boundaries.

### Bowling — line, length, delivery
Pick a **line** (wide off → wide leg), a **length** (yorker / full / good /
short) and a **delivery** (⚡ fast, 🎯 yorker, ⬆ bouncer, 🌀 spin), then bowl.
Keyboard: `1–5` for line, `Q W E R` for length, `Space` to bowl.
Yorkers and bouncers are hard to hit; spin is slower but turns. Bowl too
wide and it's a wide; overstep and it's a no-ball with a free hit next ball.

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
offline modes; online mode needs the page served over http/https.)

## Tech

- Plain HTML + CSS + JavaScript. No frameworks, no build tools.
- Canvas 2D rendering at device-pixel-ratio resolution: smooth
  vector-drawn players with run-up, bowling action and batting swing
  animations, a floodlit stadium, crowd and ball trail.
- All sound (bat crack, crowd, stumps) is synthesized with WebAudio —
  no audio files. Mute button in the top corner.
- Only external dependency: PeerJS 1.5.4 from CDN, used solely for the
  online-mode connection handshake. Offline modes work without it.

## Project structure

```
index.html        Page shell: canvas + all screens/controls
css/styles.css    Layout, panels, HUD, touch controls (responsive)
js/state.js       Teams, match state, ball-outcome rules, AI, sessionStorage
js/render.js      Canvas artwork: stadium, players, ball animation
js/audio.js       WebAudio-synthesized sound effects
js/network.js     PeerJS peer-to-peer transport (room codes, reconnect)
js/game.js        Controller: screens, turns, input, online protocol
.nojekyll         Serve files as-is on GitHub Pages
```
