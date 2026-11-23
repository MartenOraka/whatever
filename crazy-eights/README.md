# Crazy Eights

A tiny multiplayer card game (2–6 players) in ~200 lines of server code + one HTML page.
No dependencies, just Node 18+.

![screenshot](screenshot.png)

```bash
npm start          # or: node server.js
```

Open http://localhost:3000, type a name and a room code, and share the room code.
To test alone, open several browser tabs (each tab is a separate player).

## Rules
- 2 players get 7 cards, 3+ players get 5.
- Play a card matching the top card's **suit** or **rank**.
- **8s are wild**: play one any time and choose the new suit.
- Can't (or don't want to) play? **Draw** one card, then play a card or **Pass**.
- The first player to empty their hand wins.

## How it works
- `server.js` holds all game state in memory. Clients subscribe to `/events`
  (Server-Sent Events) and receive a personalized view: their own hand plus
  only the card *counts* of other players.
- Moves are `POST /action` with `{type: start|play|draw|pass}`. The server
  validates every move, so clients can't cheat.
- A player who refreshes mid-game reconnects to the same seat (id kept in `sessionStorage`).

## Easy extensions
- Special cards: 2 = next player draws two, Q = skip, A = reverse.
- Scoring across rounds, a chat box, or bots for empty seats.
