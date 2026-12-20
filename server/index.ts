// ─────────────────────────────────────────────────────────────
// Nocturne server: Socket.io rooms around the shared GameHost.
// Each socket only ever receives viewFor(itsPlayer) — the full
// GameState never leaves this process.
// ─────────────────────────────────────────────────────────────
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { GameHost } from '../shared/host';
import { AUTH_ENABLED, currentUser, handleAuth, type User } from './auth';
import { EMBLEMS, type Command, type Emblem } from '../shared/types';

const PORT = Number(process.env.PORT ?? 3001);
const DIST = resolve(process.cwd(), 'dist');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const IDLE_ROOM_MS = 30 * 60 * 1000;

interface Room {
  host: GameHost;
  tokens: Map<string, string>; // token -> playerId
  owners: Map<string, string>; // playerId -> Google account id (when sign-in is on)
  sockets: Map<string, Set<Socket>>; // playerId -> sockets
  emptySince: number | null;
}
const rooms = new Map<string, Room>();

const token = () => randomBytes(18).toString('base64url');
const pid = () => `p_${randomBytes(6).toString('hex')}`;
function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
}
const asEmblem = (e: unknown): Emblem => ((EMBLEMS as readonly unknown[]).includes(e) ? (e as Emblem) : 'moon');
const asName = (n: unknown) => (typeof n === 'string' ? n : '').slice(0, 40);

function broadcast(room: Room) {
  for (const [playerId, set] of room.sockets) {
    const v = room.host.viewFor(playerId);
    for (const s of set) s.emit('view', v);
  }
}

function makeRoom(code: string, hostId: string, name: string, emblem: Emblem, photo?: string): Room {
  const host = GameHost.create(code, { id: hostId, name, emblem, photo });
  const room: Room = { host, tokens: new Map(), owners: new Map(), sockets: new Map(), emptySince: null };
  host.subscribe(() => broadcast(room));
  host.start();
  rooms.set(code, room);
  return room;
}

function bind(room: Room, socket: Socket, playerId: string) {
  socket.data.code = room.host.state.code;
  socket.data.playerId = playerId;
  if (!room.sockets.has(playerId)) room.sockets.set(playerId, new Set());
  room.sockets.get(playerId)!.add(socket);
  room.emptySince = null;
  room.host.setConnected(playerId, true);
  socket.emit('view', room.host.viewFor(playerId));
}

// ── Static hosting of the built client (production) ─────────
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.ico': 'image/x-icon',
};
const http = createServer(async (req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  if (await handleAuth(req, res)) return;
  // Everything else needs a signed-in Google account (when sign-in is configured).
  if (AUTH_ENABLED && !currentUser(req)) {
    if (req.method === 'GET' && !(req.url ?? '').startsWith('/assets/')) {
      res.writeHead(302, { location: `/login?next=${encodeURIComponent(req.url ?? '/')}`, 'cache-control': 'no-store' });
    } else {
      res.writeHead(401, { 'cache-control': 'no-store' });
    }
    res.end();
    return;
  }
  if (!existsSync(DIST)) {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('Nocturne server is running. Start the client with `npm run dev`.');
    return;
  }
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = normalize(join(DIST, url));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  // Hashed build assets can be cached forever; index.html must always be fresh.
  const cache = file.includes(`${DIST}/assets/`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
  createReadStream(file).pipe(res);
});

// Same-origin only once sign-in is on; the open dev setup allows the Vite port.
const io = new Server(http, AUTH_ENABLED ? {} : { cors: { origin: true } });

io.use((socket, next) => {
  const user = currentUser(socket.request);
  if (AUTH_ENABLED && !user) return next(new Error('unauthorized'));
  socket.data.user = user;
  next();
});

const ownerOf = (socket: Socket) => (socket.data.user as User | null)?.sub ?? '';

/**
 * Name and photo come from the signed-in Google account: the name only as the
 * default (players may type their own), the photo only from Google and only if
 * the player has not switched it off.
 */
function identity(socket: Socket, p: { name?: unknown; usePhoto?: unknown }, fallback: string) {
  const user = socket.data.user as User | null;
  const name = asName(p?.name) || user?.given || user?.name || fallback;
  const photo = p?.usePhoto !== false && user?.picture ? user.picture : undefined;
  return { name, photo };
}

io.on('connection', (socket) => {
  socket.on('create', (p: { name?: unknown; emblem?: unknown; usePhoto?: unknown }, ack) => {
    const code = newCode();
    const id = pid();
    const me = identity(socket, p, 'Host');
    const room = makeRoom(code, id, me.name, asEmblem(p?.emblem), me.photo);
    const t = token();
    room.tokens.set(t, id);
    room.owners.set(id, ownerOf(socket));
    bind(room, socket, id);
    ack?.({ ok: true, code, token: t, playerId: id });
  });

  socket.on('join', (p: { code?: unknown; name?: unknown; emblem?: unknown; usePhoto?: unknown }, ack) => {
    const room = rooms.get(String(p?.code ?? '').toUpperCase());
    if (!room) return ack?.({ ok: false, error: 'err.noTable' });
    const id = pid();
    const me = identity(socket, p, 'Stranger');
    const err = room.host.join(id, me.name, asEmblem(p?.emblem), me.photo);
    if (err) return ack?.({ ok: false, error: err });
    const t = token();
    room.tokens.set(t, id);
    room.owners.set(id, ownerOf(socket));
    bind(room, socket, id);
    ack?.({ ok: true, code: room.host.state.code, token: t, playerId: id });
  });

  socket.on('resume', (p: { code?: unknown; token?: unknown }, ack) => {
    const room = rooms.get(String(p?.code ?? '').toUpperCase());
    const id = room?.tokens.get(String(p?.token ?? ''));
    if (!room || !id || !room.host.state.players.some((x) => x.id === id)) {
      return ack?.({ ok: false, error: 'err.seatGone' });
    }
    // A seat can only be reclaimed by the Google account that took it.
    if (AUTH_ENABLED && room.owners.get(id) !== ownerOf(socket)) {
      return ack?.({ ok: false, error: 'err.seatOther' });
    }
    bind(room, socket, id);
    ack?.({ ok: true, code: room.host.state.code, token: String(p.token), playerId: id });
  });

  socket.on('cmd', (cmd: Command, ack) => {
    const room = rooms.get(socket.data.code);
    if (!room || !socket.data.playerId || !cmd || typeof cmd !== 'object') return ack?.({ ok: false, error: 'err.notSeated' });
    ack?.(room.host.dispatch(socket.data.playerId, cmd));
  });

  socket.on('leave', () => {
    const room = rooms.get(socket.data.code);
    const id = socket.data.playerId as string | undefined;
    if (!room || !id) return;
    room.sockets.get(id)?.delete(socket);
    for (const [t, p] of room.tokens) if (p === id) room.tokens.delete(t);
    if (room.host.state.phase === 'lobby') room.host.leave(id);
    else room.host.setConnected(id, false);
    socket.data.playerId = undefined;
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.code);
    const id = socket.data.playerId as string | undefined;
    if (!room || !id) return;
    const set = room.sockets.get(id);
    set?.delete(socket);
    if (!set?.size) {
      room.sockets.delete(id);
      room.host.setConnected(id, false);
    }
    if (!room.sockets.size) room.emptySince = Date.now();
  });
});

setInterval(() => {
  for (const [code, room] of rooms) {
    if (room.emptySince && Date.now() - room.emptySince > IDLE_ROOM_MS) {
      room.host.stop();
      rooms.delete(code);
    }
  }
}, 60_000);

http.listen(PORT, '0.0.0.0', () => {
  console.log(`🌙 Nocturne server on http://localhost:${PORT}`);
  console.log(AUTH_ENABLED ? '🔒 Google sign-in is required.' : '🔓 Google sign-in is off (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to require it).');
});
