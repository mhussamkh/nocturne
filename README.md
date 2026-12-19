# Nocturne

A responsive werewolf (Mafia) social deduction game, styled like a candlelit gothic parlour. You can play solo against bots in the browser, or online with friends using 4-letter room codes.

## Quick start

You need Node 18 or later (Node 20+ recommended).

```bash
npm install
npm run dev
```

- Client: http://localhost:5173 (also on your LAN IP, so phones on the same Wi‑Fi can join)
- Server: http://localhost:3001 (Socket.io)

Pick **Play solo with bots** to start a game straight away, or **Host a table** to get a room code and an invite link (`?room=CODE`).

### Production

```bash
npm run build      # typecheck + build the client into dist/
npm start          # one Node process serves dist/ and the websocket on $PORT (default 3001)
```

## Deploy

Online play needs a host that keeps one Node process running with WebSockets. Serverless hosts such as Vercel or Netlify Functions can't do that, so use Render, Railway or Fly.io. The repo already includes a `Dockerfile`, `render.yaml` and `fly.toml`. The server listens on `$PORT` and has a health check at `/healthz`.

- **Render:** push to GitHub, then go to New → Blueprint and pick the repo. On the free plan the service sleeps when idle, so the first visit after a quiet spell takes a while to load.
- **Railway:** New Project → Deploy from GitHub repo. It finds the Dockerfile automatically. Then go to Settings → Networking → Generate Domain.
- **Fly.io:** run `fly launch --copy-config`, then `fly deploy`.

Rooms live in memory, so:
- run **one** instance (no horizontal scaling)
- a redeploy or restart ends games in progress

For solo play only, `npm run build:single` makes `dist-single/index.html`, which you can drop onto any static host.

### Single-file build (solo only)

```bash
npm run build:single   # dist-single/index.html: fonts, code and styles inlined; no server needed
```

### Tests

```bash
npm run typecheck
npm run simulate -- 400   # plays 400 all-bot games through the real engine and checks every view for leaks
```

## Google sign-in

When `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, every page and every game connection requires a Google account. Without them the site is open, which is how local development runs.

| Variable | Required | Purpose |
|---|---|---|
| `GOOGLE_CLIENT_ID` | yes | OAuth client ID ("Web application" type) |
| `GOOGLE_CLIENT_SECRET` | yes | That client's secret: set it in your host's dashboard, never in code |
| `PUBLIC_URL` | recommended | e.g. `https://your-app.up.railway.app`, used to build the callback URL |
| `ALLOWED_EMAILS` | no | Guest list: `a@gmail.com, b@gmail.com, @yourfamily.org`. Leave empty to let any Google account in |
| `SESSION_SECRET` | no | Signs session cookies. Defaults to a key derived from the client secret |

**Setting up the Google client**
1. In Google Cloud Console, open **Google Auth Platform** and click **Get started**. Choose **External** for the audience.
2. Go to **Clients** → **Create client** → **Web application**, and add:
   - Authorized JavaScript origin: `https://<your domain>`
   - Authorized redirect URI: `https://<your domain>/auth/google/callback`
3. Copy the client ID and secret into your host's environment variables.
4. Under **Audience**, publish the app so anyone can sign in. While it's in Testing, only the test users you list can.

How it works:
- **Sign-in:** Google sign-in uses the authorization-code flow with PKCE. The session is a signed, HttpOnly, SameSite=Lax cookie that lasts 30 days, so no database is needed.
- **Invite links:** an invite link such as `/?room=ABCD` survives the trip through the sign-in page.
- **Seats:** an online seat can only be reclaimed by the Google account that took it.

`npm run test:auth` runs 30 end-to-end checks of the flow against a stand-in for Google's token endpoint.

## Architecture

```
shared/            Pure TypeScript, runs on the server and in the browser
  types.ts         Domain types, commands, and the per-player view
  roles.ts         Role catalogue, presets, composition and validation
  engine.ts        Authoritative state machine: commands + tick()
  rules.ts         Who may read or write which chat, and who may see which role
  view.ts          viewFor(state, playerId): the only thing that ever leaves the host
  bots.ts          Bot brains and scheduling (fair: they use only what their seat knows)
  host.ts          GameHost: owns state, runs the clock and bots, notifies listeners
server/index.ts    Socket.io rooms, reconnect tokens, and static hosting of dist/
src/
  net/             Transport interface + LocalTransport (in-tab host) + SocketTransport
  store/           Zustand stores: game connection, UI, private notes
  screens/         Home, Lobby, Game
  components/      Player table, action panel, chat, role card, overlays, icons
  lib/             Sound (Web Audio, no files), action/intent helpers
scripts/simulate.ts  Headless soak test
```

**Swapping networking.** The UI only talks to the `Transport` interface (`src/net/transport.ts`). Solo play runs the same `GameHost` that the server runs, in the browser tab. To move to Supabase Realtime or Firebase, implement `send`, `onView` and `onStatus`, and keep the host authoritative. Don't broadcast raw state.

**Secrets never leave the host.** Every client receives `viewFor(state, itsPlayerId)`. Roles, pack chat, Seer results, night picks, anonymous votes and the private timeline are filtered out unless that seat is entitled to them. `npm run simulate` checks this on every few ticks of hundreds of games.

## Game flow

Lobby → Role reveal → Night → Dawn → Day discussion → Vote (→ 20 s runoff on a tie, optional) → Verdict → Night … with a Hunter's shot inserted after any Hunter death. Win conditions are checked after every resolution:

- **Village** wins when no werewolves remain.
- **Werewolves** win when living wolves ≥ everyone else alive.

| Role | Team | Power |
|---|---|---|
| Werewolf | Wolves | Pick a victim with the pack each night (private pack chat; paw markers show the pack's picks). The night ends early once the pack agrees. |
| Seer | Village | Inspect one player per night; the result arrives at once. |
| Doctor | Village | Protect one player from the wolves; not the same player two nights running. |
| Witch | Village | Sees the wolves' mark. One Save and one Poison per game. |
| Hunter | Village | On death (night or vote), takes one player down too. No ghost vision until the shot is taken. |
| Villager | Village | Reason, accuse, vote. |

Presets: **Classic** (wolves, Seer, Doctor), **Strategic** (+Hunter, +Witch at 8+), **Chaotic** (all powers, an extra wolf at 10+), or **Custom**.

## Features

- Day and night palettes that crossfade, with an optional parchment theme for daylight (in the ☰ menu)
- Press-and-hold role card, so the role hides when you let go; it can switch to tap-to-toggle
- Mobile: sticky top bar, Table / Chat / Log / My role tabs, 44 px targets, safe-area padding
- Desktop: three panels (role, notes and history on the left; the table in the centre; chat on the right)
- Accusation markers, "call the vote" readiness, live vote tallies (hidden when voting is anonymous)
- Private Suspect/Trusted tags and notes, saved per table in your browser
- Ghost mode: the dead see every role and talk only to each other
- Reconnect: online seats resume with a token in `localStorage`, and solo games resume where you left off
- Sound, muted by default: synthesized chimes, a heartbeat and howl at nightfall, a bell at daybreak
- Respects `prefers-reduced-motion`; ARIA labels on cards and controls; full keyboard support
