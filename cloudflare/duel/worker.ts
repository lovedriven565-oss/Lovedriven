import { newRace, tick, action, riderY, type Race } from '../../src/lanterns/race';
import { STEP } from '../../src/lanterns/course';

type Player = {
  ws: WebSocket;
  ready: boolean;
  race: Race;
  frames: number;
  last: number;
  tokens: number;
};

export default {
  fetch(req: Request, env: { DUELS: DurableObjectNamespace; ASSETS: Fetcher }) {
    const url = new URL(req.url);
    if (url.pathname === '/' && !url.searchParams.has('track')) {
      url.searchParams.set('track', 'lanterns');
      return Response.redirect(url.href, 302);
    }
    if (!url.pathname.startsWith('/duel/')) return env.ASSETS.fetch(req);
    if (url.pathname === '/duel/health') return Response.json({ protocol: 1 });
    if (!/^\/duel\/(bridge|full)\/[a-f0-9]{32}$/.test(url.pathname))
      return new Response('Unknown room', { status: 404 });
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 });
    if (req.headers.get('Origin') !== url.origin) return new Response('Invalid origin', { status: 403 });
    return env.DUELS.get(env.DUELS.idFromName(url.pathname)).fetch(req);
  },
};

const silent = () => {};
const time = (p: Player) => Math.round(p.frames * STEP * 100);
const send = (p: Player, data: object) => {
  try {
    p.ws.send(JSON.stringify(data));
  } catch {
    /* close handler clears the room */
  }
};

export class Duel {
  players = new Set<Player>();
  start = 0;
  round = 0;
  sprint = false;
  timer?: ReturnType<typeof setTimeout>;

  private expire(seconds: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      for (const p of this.players) p.ws.close(4003, 'timeout');
    }, seconds * 1000);
  }

  private lobby() {
    for (const p of this.players) {
      send(p, {
        type: 'lobby',
        count: this.players.size,
        ready: p.ready,
        peerReady: [...this.players].some((q) => q !== p && q.ready),
      });
    }
  }

  private leave(p: Player) {
    if (!this.players.delete(p)) return;
    if (this.start || this.round) {
      for (const other of this.players) other.ws.close(4002, 'left');
      this.players.clear();
      this.start = 0;
    } else {
      for (const other of this.players) other.ready = false;
      this.lobby();
    }
    if (!this.players.size) clearTimeout(this.timer);
  }

  private receive(p: Player, raw: unknown) {
    if (!this.players.has(p)) return;
    const now = Date.now();
    p.tokens = Math.min(60, p.tokens + (now - p.last) * 0.035);
    p.last = now;
    if (--p.tokens < 0 || typeof raw !== 'string' || raw.length > 1800) return p.ws.close(4004, 'bad input');
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return p.ws.close(4004, 'bad input');
    }
    if (m?.type === 'ping') return send(p, { type: 'pong', sent: m.sent, now });
    if (m?.type === 'ready' && !this.start && this.players.size === 2) {
      p.ready = true;
      if (![...this.players].every((q) => q.ready)) return this.lobby();
      this.start = now + 3500;
      this.round++;
      this.expire(this.sprint ? 50 : 135);
      for (const q of this.players) {
        q.ready = false;
        q.frames = 0;
        q.race = newRace(this.sprint);
        q.race.phase = 'run';
        send(q, { type: 'start', at: this.start, now, round: this.round });
      }
      return;
    }
    if (!this.start || m?.type !== 'input' || m.round !== this.round || p.race.phase !== 'run') return;
    // Replay quantized inputs in the same fixed-step simulation. No client-supplied poses or scores.
    const steps = m.steps;
    if (
      now - this.start - p.frames * STEP * 1000 > 3500 ||
      !Array.isArray(steps) ||
      steps.length < 1 ||
      steps.length > 60 ||
      m.from !== p.frames ||
      (p.frames + steps.length) * STEP * 1000 > now - this.start + 180 ||
      steps.some((v) => !Number.isInteger(v) || v < 0 || v > 4001)
    )
      return p.ws.close(4004, 'bad input');
    for (const v of steps) {
      if (v & 1) action(p.race, silent);
      tick(p.race, ((v >> 1) - 1000) / 1000, silent);
      p.frames++;
      if (p.race.phase !== 'run') break;
    }
    const r = p.race;
    for (const q of this.players)
      if (q !== p)
        send(q, {
          type: 'pose',
          round: this.round,
          z: r.z,
          x: r.x,
          high: r.high,
          y: riderY(r),
          speed: r.speed,
          spin: r.spin,
          done: r.phase !== 'run',
        });
    if ([...this.players].every((q) => q.race.phase !== 'run')) {
      this.start = 0;
      this.expire(300);
      for (const q of this.players) {
        const peer = [...this.players].find((other) => other !== q)!;
        send(q, { type: 'result', own: time(q), peer: time(peer) });
      }
    }
  }

  fetch(req: Request) {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    if (this.players.size >= 2) ws.close(4001, 'full');
    else {
      this.sprint = new URL(req.url).pathname.startsWith('/duel/bridge/');
      const p: Player = {
        ws,
        ready: false,
        race: newRace(this.sprint),
        frames: 0,
        last: Date.now(),
        tokens: 60,
      };
      this.players.add(p);
      ws.addEventListener('message', (e) => this.receive(p, e.data));
      ws.addEventListener('close', () => this.leave(p));
      ws.addEventListener('error', () => this.leave(p));
      this.expire(300);
      this.lobby();
    }
    return new Response(null, { status: 101, webSocket: client });
  }
}
