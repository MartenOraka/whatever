# Bomberman × Tron hybrid — Team Task List

A real-time multiplayer browser game for 2–4 players, built with **DOM elements only (no canvas)**.

- **Core** = required by the brief and the review checklist. Must be done.
- **Bonus** = extra features. They must be switched on by a **flag** or a **setting**, so the default game matches the brief exactly.

---

## Game summary (everyone reads this)

| Topic | Decision |
|---|---|
| Players | 2–4, each starts in a corner |
| Board | 21×15 grid with fixed, mirrored pillars (fair for everyone) |
| Movement | Hold a key to move, release to stop. About 5 cells/second. No "always moving" mode |
| Trails | Every cell you leave becomes a wall in your colour. Trails and pillars **block** you; walking into them does not kill you |
| Bombs | 1 at a time, 2.5 s fuse, + shaped blast reaching 2 cells. Blasts clear trails, stop at pillars, set off other bombs and **eliminate** players |
| Scoring | +1 per elimination, +3 for the last player standing |
| Rounds | 3 rounds with a 3-minute round timer each, then sudden death (random bombs). Highest total wins. Ties → tie-break round (or "Draw" screen) |
| Speeds | Server updates the game 20–30×/s. Browsers draw at 60 FPS with `requestAnimationFrame` and slide players smoothly between updates |
| Hosting | Whoever runs the server is the host. The server prints a **host link** (secret token) and a **public link**. Everyone (host included) uses the public tunnel link so delay is equal. If the host leaves, the room closes |
| Messages | No chat box. Emote pop-ups only ("Hi!", "I'll get you!", "Explode this!", "Haha!", …) |
| Pause | Unlimited by default. Anti-griefing limits only with `--pause-limit` |

### Bonus flags (server start options)

| Flag | Effect |
|---|---|
| `--pause-limit` | 1 pause per player per game, max 30 s, then auto-resume with 3-2-1 countdown |
| `--powerups` | Power-ups: bigger blast, extra bomb, speed boost, ghost (walk through trails for 3 s) |
| `--maps` | Host can pick extra maps / generated map in the waiting room (default map stays default) |

Personal settings (per player, saved in the browser): sound-effects volume, music volume, key rebinding, colour-blind mode, pacifist skin, emotes. Phone touch controls appear only on touch screens.

---

## Step 0 — all three together (before splitting up)

- [ ] Write `PROTOCOL.md` — the messages between browser and server:

  | Direction | Message | Data |
  |---|---|---|
  | browser → server | `join` | `{name, hostToken?}` |
  | | `start` | `{map?}` (host only) |
  | | `input` | `{dir: "up" \| "down" \| "left" \| "right" \| null}` |
  | | `bomb` | – |
  | | `pause` / `resume` / `quit` | – |
  | | `emote` | `{id}` (a number, never free text) |
  | server → browser | `lobby` | `{players: [{id, name, color, isHost}], youId, settings}` |
  | | `error` | `{message}` e.g. "Name already taken" |
  | | `state` (20–30×/s) | `{timeLeft, round, paused, grid, players: [{id, x, y, alive, score, powerups}], bombs: [{x, y, fuse}], explosions: [{cells}]}` |
  | | `event` | `{type, by, ...}` — `paused`, `resumed`, `autoResumed`, `quit`, `left`, `elimination`, `roundStart`, `roundEnd`, `gameOver`, `emote`, `powerup` |
  | | `roomClosed` | `{reason}` |

- [ ] Agree on the grid string: one character per cell — `.` empty, `#` pillar, `0`–`3` player trail, `P` power-up.
- [ ] Create `shared/config.js` with **all** tuning numbers (speed, fuse, blast range, points, round length, tick rate, pause limits, emote cooldown).
- [ ] Set up the folder layout and git branches. Merge small pieces often.

```
server/   index.js  lobby.js  game.js  maps.js           ← Person A
shared/   config.js                                       ← everyone
public/   js/render.js  js/main.js  js/fakeServer.js
          css/game.css                                    ← Person B
public/   index.html  js/net.js  js/input.js  js/ui.js
          js/sound.js  js/settings.js  css/ui.css         ← Person C
tests/                                                    ← A (unit), C (end-to-end)
README.md                                                 ← Person C
```

---

## Person A — Server and game rules

### Core
- [ ] Node server with WebSockets (`ws`), also serves `public/` and `shared/`.
- [ ] On start-up, print the **host link** (with secret token) and the **public link**. The host token must also work on the public tunnel link.
- [ ] Lobby:
  - [ ] Names are unique, **ignoring case and extra spaces** ("Bob" = "bob" = " Bob "). Empty names rejected. Max length ~16.
  - [ ] Max 4 players. Each gets a colour and a corner.
  - [ ] Only the host can start, and only with 2–4 players.
  - [ ] New players cannot join a game that is already running.
- [ ] Host disconnects → send `roomClosed` to everyone and reset the server.
- [ ] Game loop at 20–30 updates/second, independent of anyone's frame rate.
- [ ] Movement: one cell per step while a direction is held. Pillars and trails block. Leave a trail behind.
- [ ] Bombs: fuse, + shaped blast, clearing trails, stopping at pillars, chain reactions, eliminations.
- [ ] Scoring, rounds, round timer, sudden death, final winner → `gameOver` event.
- [ ] Tie rule: tie-break round (or draw) — never pick a random winner silently.
- [ ] Timer lives **only on the server** and is sent in every `state`, so all players see the same time.
- [ ] Pause / resume / quit — each announced to everyone with the player's name. Pause freezes the game loop **and** the timer.
- [ ] Player quits or disconnects mid-game → announce "X left the game", remove their character. If one player is left, end the game.
- [ ] Never crash: wrap all message handling in `try/catch`, ignore invalid messages (moving while dead, bombing while paused, non-host pressing start, etc.).
- [ ] Default map: one fixed, mirrored layout.

### Bonus
- [ ] `--pause-limit`: 1 pause per player per game, max 30 s, auto-resume (announced as `autoResumed`), 3-2-1 countdown after any resume. Refused pauses send a clear `error` ("Alice has no pauses left").
- [ ] `--powerups`: mirrored placement at round start + mirrored spawns every ~20 s. Effects: bigger blast, extra bomb, speed boost, ghost (3 s).
- [ ] `--maps`: 2–3 extra fixed maps + a generated map (random quarter → mirror ×4 → keep corners clear → flood-fill check that everyone can reach each other).
- [ ] Emotes: relay emote ids to everyone. Max 1 per player every 2 s.
- [ ] Unit tests: movement, blocking, blasts, chain reactions, scoring, ties, pause rules, name uniqueness.

---

## Person B — Drawing the game and performance

### Core
- [ ] `fakeServer.js` that sends made-up `state` messages, so you can work before A's server is ready.
- [ ] Create the 315 board `<div>`s **once**. After that, only change their CSS class.
- [ ] One `<div>` per player, moved **only** with `transform: translate3d()` (never `top`/`left`).
- [ ] One `requestAnimationFrame` loop that slides players between server positions, based on elapsed time (works on 60, 120, 144 Hz screens).
- [ ] Your own character moves instantly on key press (prediction) and snaps to the server position if they disagree.
- [ ] Bomb fuse animation, explosion flash/fade, elimination animation. Animate only `transform` and `opacity`.
- [ ] Reuse bomb/explosion `<div>`s from a pool. Never create or delete elements every frame.
- [ ] **Pause:** `requestAnimationFrame` keeps running while paused (never `cancelAnimationFrame`). Just stop moving things.
- [ ] No `backdrop-filter` / blur on overlays (pause menu, end screen) — use a semi-transparent background.
- [ ] Performance proof: record Chrome DevTools Performance traces of normal play **and of pausing/resuming**. Fix dropped frames. Save screenshots for the review.
- [ ] Search the code for `canvas` and check no library uses it.

### Bonus
- [ ] FPS counter shown with `?fps`.
- [ ] Power-up graphics, and effects on players (e.g. glow while ghost is active).
- [ ] Colour-blind patterns (stripes, dots, etc.) for trails and players.
- [ ] Pacifist skin: water balloons instead of bombs, confetti/splashes instead of explosions, "soaked" instead of "eliminated". Cosmetic only, via a `pacifist` class on the page. All effects made with `<div>`s (no confetti libraries — many use canvas). No strobing/fast flashing. No full-board CSS filters.
- [ ] Emote speech bubbles above characters (~2 s).
- [ ] Different look per map and a map preview in the waiting room.
- [ ] Phones: board scales to fit the screen, landscape layout.

---

## Person C — Screens, controls, sound and deployment

### Core
- [ ] `net.js`: WebSocket connection, send/receive, message when the connection drops.
- [ ] Name screen (players land here straight from the URL), with an error when the name is taken or empty.
- [ ] Waiting room listing players. Only the host sees an active **Start** button, enabled with 2–4 players.
- [ ] "Host left — room closed" screen.
- [ ] Keyboard (`input.js`):
  - [ ] Arrows/WASD to move, Space for bomb, Esc for menu.
  - [ ] Track held keys in a set, ignore repeat events (`e.repeat`) — no long-press glitches.
  - [ ] Send `input` only when the direction actually changes.
  - [ ] Release all keys when the window loses focus.
- [ ] In-game menu: Pause / Resume / Quit.
- [ ] Messages to all players: "Alice paused the game", "Bob resumed", "Carol quit", "Dave left".
- [ ] On-screen info: live scoreboard (all players), round timer from the server, round number, elimination messages.
- [ ] End screen showing the winner (and a draw screen for ties).
- [ ] Sound effects (Web Audio): countdown, bomb placed, explosion, elimination, round won, game over. The Join click unlocks audio.
- [ ] Get the game online: `cloudflared tunnel --url http://localhost:3000` (ngrok as backup). Test from a phone on **mobile data** (different network) and from 4 computers.
- [ ] README (reviewers will clone and run it themselves):
  - [ ] Project overview
  - [ ] Requirements (Node version), `npm install`, `npm start`
  - [ ] How to share the game online with the tunnel, and that the host should use the public link too
  - [ ] How to play (controls, rules, scoring)
  - [ ] List of flags and bonus features, and a note that the default game matches the brief

### Bonus
- [ ] Settings **overlay** (not a separate page — that would disconnect you), opened from the start screen and the in-game menu, saved in `localStorage`:
  - [ ] Sound-effects volume (default **on**) and music volume (default low/off)
  - [ ] Key rebinding, with conflict check and "Reset to defaults"
  - [ ] Colour-blind mode toggle
  - [ ] Pacifist mode toggle (with alternative sounds)
- [ ] Background music.
- [ ] Pause-limit display: "Pauses left: 1/0", countdown while paused, greyed-out Pause button once used.
- [ ] Emotes on keys 1–6 + clickable buttons + a sound.
- [ ] Power-up pickup sound and power-up icons on the scoreboard.
- [ ] Map choice in the waiting room (host only, with `--maps`).
- [ ] Rematch button on the end screen.
- [ ] Phones: on-screen arrows + bomb button, only on touch screens. `touch-action: none` so the page doesn't scroll/zoom. Note in README that phone players are at a disadvantage.
- [ ] Optional end-to-end test: Playwright opens 4 browser windows, plays a short game, checks scores and winner.

---

## Timeline

| Phase | Person A | Person B | Person C |
|---|---|---|---|
| 1. Basics | Server, host link, lobby, names | Fake server, board, players | `net.js`, name screen, waiting room |
| 2. Core game | Movement, trails, bombs | Smooth movement, bombs, explosions | Keyboard, scoreboard, timer |
| 3. Connect everything | **All together:** real games in 4 browser windows, fix bugs | | |
| 4. Complete the brief | Rounds, ties, pause/quit, disconnects, game over | Pause-safe animation loop, performance proof | Menu, messages, sound, end screen, tunnel, README |
| 5. Extras (in this order) | Emotes → pause limit → power-ups → maps → tests | Bubbles → colour-blind → power-ups → pacifist → phones | Emotes → settings → colour-blind → pacifist → phones |

**If someone falls behind:** C can take over A's map generator (only needs the grid format). B can take over C's settings overlay.

---

## Self-review checklist (run before submitting — same as the reviewers' list)

Test with **4 real computers on different networks**, running the **default** game (no flags).

### Functional — all must pass
- [ ] Game has playable characters and is competitive (not a words/numbers game)
- [ ] Characters are equal; everyone has an equal chance (mirrored map, equal delay via public link)
- [ ] Works with exactly 2, 3 and 4 players
- [ ] Every player sees all other players and their actions in real time
- [ ] Each player joins from their own computer's browser
- [ ] Joining works from the tunnel URL on a different network (tested on mobile data)
- [ ] Players can type a name; duplicate names rejected (incl. different case / spaces)
- [ ] Lead player can start once 2–4 players are present
- [ ] No crashes; stable for a full game (incl. players leaving mid-game)
- [ ] No dropped frames, 60 FPS, smooth `requestAnimationFrame` (Performance trace)
- [ ] No canvas anywhere (code search + DevTools Elements check)
- [ ] Pause menu with pause/resume and quit
- [ ] Pause / resume / quit shows the player's name to everyone
- [ ] No dropped frames while pausing; `requestAnimationFrame` unaffected (Performance trace)
- [ ] Scoring works; everyone sees every player's score; updates in real time
- [ ] Winner displayed at the end (ties handled)
- [ ] Timer visible; identical on all screens (also after pause)

### Quality — scored
- [ ] Keyboard play is smooth, no delay, no long-press glitches
- [ ] Range of sound effects
- [ ] Goes beyond the minimum (bonus flags and settings work)
- [ ] Minimal lag over the internet
- [ ] Looks good and creative
- [ ] Fun to play (playtest and tune `config.js`)
- [ ] Extra features: power-ups, maps, emotes, settings, colour-blind, pacifist, phones

---

## Review prep (everyone)

- [ ] Each person can demo and explain their own part.
- [ ] Everyone understands `PROTOCOL.md` and how the server game loop (20–30/s) feeds the browser animation loop (60 FPS).
- [ ] Demo order: default game first (exactly as the brief), then turn on the flags and settings.
- [ ] Prepare 2–3 problems you hit and how you solved them (e.g. smooth movement over a slow network, long-press keys, host delay advantage, staying at 60 FPS while paused).
