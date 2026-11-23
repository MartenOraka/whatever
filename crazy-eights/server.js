// Crazy Eights — tiny multiplayer card game server.
// No dependencies: plain Node http + Server-Sent Events (server -> client)
// and JSON POSTs (client -> server).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const MAX_PLAYERS = 6;

const rooms = {}; // code -> room

// ---------- game logic ----------

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push({ r, s, id: r + s });
  return shuffle(deck);
}

function getRoom(code) {
  if (!rooms[code]) {
    rooms[code] = { code, players: [], deck: [], discard: [], suit: null,
                    turn: 0, started: false, winner: null, hasDrawn: false,
                    log: 'Waiting for players…' };
  }
  return rooms[code];
}

const top = (room) => room.discard[room.discard.length - 1];
const current = (room) => room.players[room.turn];

function canPlay(room, card) {
  return card.r === '8' || card.s === room.suit || card.r === top(room).r;
}

function drawCard(room) {
  if (room.deck.length === 0) {
    // Reshuffle everything but the top discard back into the deck.
    const t = room.discard.pop();
    room.deck = shuffle(room.discard);
    room.discard = [t];
  }
  return room.deck.pop(); // may be undefined if truly out of cards
}

function startGame(room) {
  room.deck = newDeck();
  const handSize = room.players.length === 2 ? 7 : 5;
  for (const p of room.players) p.hand = room.deck.splice(0, handSize);
  // Starting card must not be an 8.
  const i = room.deck.findIndex((c) => c.r !== '8');
  room.discard = room.deck.splice(i, 1);
  room.suit = top(room).s;
  room.turn = 0;
  room.started = true;
  room.winner = null;
  room.hasDrawn = false;
  room.log = `Game started! ${current(room).name} goes first.`;
}

function nextTurn(room) {
  room.turn = (room.turn + 1) % room.players.length;
  room.hasDrawn = false;
}

// Returns an error string, or null on success.
function handleAction(room, player, a) {
  if (a.type === 'start') {
    if (room.started && !room.winner) return 'Game already running';
    if (room.players.length < 2) return 'Need at least 2 players';
    startGame(room);
    return null;
  }
  if (!room.started || room.winner) return 'Game is not running';
  if (current(room) !== player) return 'Not your turn';

  if (a.type === 'play') {
    const idx = player.hand.findIndex((c) => c.id === a.card);
    if (idx < 0) return 'You do not have that card';
    const card = player.hand[idx];
    if (!canPlay(room, card)) return 'That card does not match';
    if (card.r === '8' && !SUITS.includes(a.suit)) return 'Pick a suit for your 8';
    player.hand.splice(idx, 1);
    room.discard.push(card);
    room.suit = card.r === '8' ? a.suit : card.s;
    room.log = `${player.name} played ${card.id}` + (card.r === '8' ? ` and chose ${a.suit}` : '');
    if (player.hand.length === 0) {
      room.winner = player.name;
      room.log = `🎉 ${player.name} wins!`;
    } else {
      nextTurn(room);
    }
    return null;
  }

  if (a.type === 'draw') {
    if (room.hasDrawn) return 'You already drew — play or pass';
    const card = drawCard(room);
    room.hasDrawn = true;
    if (card) player.hand.push(card);
    room.log = `${player.name} drew a card`;
    return null;
  }

  if (a.type === 'pass') {
    if (!room.hasDrawn) return 'Draw a card before passing';
    room.log = `${player.name} passed`;
    nextTurn(room);
    return null;
  }

  return 'Unknown action';
}

// What one specific player is allowed to see.
function view(room, me) {
  return {
    code: room.code,
    started: room.started,
    winner: room.winner,
    log: room.log,
    suit: room.suit,
    top: room.started ? top(room) : null,
    deckCount: room.deck.length,
    hasDrawn: room.hasDrawn,
    myTurn: room.started && !room.winner && current(room) === me,
    players: room.players.map((p, i) => ({
      name: p.name, cards: p.hand.length, online: !!p.stream,
      turn: room.started && !room.winner && i === room.turn, me: p === me,
    })),
    hand: me.hand.map((c) => ({ ...c, playable: room.started && canPlay(room, c) })),
  };
}

function broadcast(room) {
  for (const p of room.players) {
    if (p.stream) p.stream.write(`data: ${JSON.stringify(view(room, p))}\n\n`);
  }
}

// ---------- http ----------

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(path.join(__dirname, 'public', 'index.html')).pipe(res);
  }

  // Join a room + subscribe to updates.
  if (req.method === 'GET' && url.pathname === '/events') {
    const code = (url.searchParams.get('room') || '').trim().toUpperCase().slice(0, 12);
    const id = url.searchParams.get('id') || '';
    const name = (url.searchParams.get('name') || 'Player').trim().slice(0, 20);
    if (!code || !id) { res.writeHead(400); return res.end('room and id required'); }

    const room = getRoom(code);
    let player = room.players.find((p) => p.id === id);
    if (!player) {
      if (room.started && !room.winner) { res.writeHead(409); return res.end('Game in progress'); }
      if (room.players.length >= MAX_PLAYERS) { res.writeHead(409); return res.end('Room is full'); }
      player = { id, name, hand: [], stream: null };
      room.players.push(player);
      room.log = `${name} joined`;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    player.stream = res;
    broadcast(room);

    req.on('close', () => {
      if (player.stream === res) player.stream = null;
      // Players who leave the lobby are removed; mid-game they can reconnect.
      if (!room.started || room.winner) {
        const i = room.players.indexOf(player);
        if (i >= 0 && !player.stream) room.players.splice(i, 1);
        if (room.players.length === 0) delete rooms[code];
      }
      if (rooms[code]) broadcast(room);
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/action') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => {
      let a, err;
      try { a = JSON.parse(body); } catch { a = {}; err = 'Bad request'; }
      const room = rooms[String(a.room || '').toUpperCase()];
      const player = room && room.players.find((p) => p.id === a.id);
      if (!err) err = player ? handleAction(room, player, a) : 'You are not in this room';
      res.writeHead(err ? 400 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err }));
      if (!err) broadcast(room);
    });
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Crazy Eights running on http://localhost:${PORT}`));
}
module.exports = { server, handleAction, getRoom, rooms };
