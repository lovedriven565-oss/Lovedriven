import { FINISH, STEP, SPRINT, clamp, mix, roadY } from './course';
import { type Race, action, tick, type Effect, TEAM_BOOST_INPUT, teamBoost } from './race';

export type Pose = {
  z: number;
  x: number;
  y: number;
  high: boolean;
  speed: number;
  spin: number;
  done: boolean;
};
const invitation = /^#(duel|coop)=([0-9a-f]{32})$/.exec(location.hash);
export const invited = invitation?.[2];
export const cooperative = invitation?.[1] === 'coop';
export function gameLink(sprint: boolean, id?: string, coop = false) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('track', 'lanterns');
  if (sprint || coop) url.searchParams.set('run', 'bridge');
  if (id) url.hash = (coop ? 'coop=' : 'duel=') + id;
  return String(url);
}

export class FriendRace {
  socket: WebSocket;
  count = 0;
  ready = false;
  peerReady = false;
  error = '';
  round = 0;
  startAt = 0;
  countdown = 0;
  pairs = 0;
  score?: { own: number; peer: number };
  pose: Pose;
  private target?: Pose;
  private received = 0;
  private offset?: number;
  private samples: number[] = [];
  private sent = 0;
  private tap = false;
  private boosts = 0;
  private startTimer = 0;
  private heartbeat = 0;

  constructor(
    readonly sprint: boolean,
    id: string,
    private refresh: () => void,
    private start: () => void,
    coop = false,
  ) {
    this.pose = this.initial();
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = (this.socket = new WebSocket(
      protocol + '//' + location.host + '/duel/' + (coop ? 'coop' : sprint ? 'bridge' : 'full') + '/' + id,
    ));
    const ping = () => this.send({ type: 'ping', sent: performance.now() });
    socket.onopen = () => {
      ping();
      this.heartbeat = window.setInterval(ping, 6000);
    };
    socket.onclose = (e) => {
      this.error =
        (
          {
            4001: 'В комнате уже двое',
            4002: 'Друг вышел из заезда',
            4003: 'Время ожидания истекло',
            4004: 'Потеряна синхронизация',
          } as Record<number, string>
        )[e.code] || 'Нет связи с комнатой';
      this.dispose();
      refresh();
    };
    socket.onmessage = (event) => {
      const m = JSON.parse(event.data);
      const now = performance.now();
      if (m.type === 'pong') {
        this.offset = m.now - (now + m.sent) / 2;
        return;
      }
      if (m.type === 'pose') {
        if (m.round !== this.round) return;
        this.target = m;
        this.received = now;
        return;
      }
      if (m.type === 'lobby') {
        this.count = m.count;
        this.ready = m.ready;
        this.peerReady = m.peerReady;
      }
      if (m.type === 'team' && coop && m.round === this.round) {
        this.boosts += Math.max(0, m.pairs - this.pairs);
        this.pairs = m.pairs;
      }
      if (m.type === 'result') {
        this.score = { own: m.own, peer: m.peer };
        this.ready = this.peerReady = false;
      }
      if (m.type === 'start') {
        this.round = m.round;
        this.startAt = m.at - (this.offset ?? m.now - now);
        this.samples = [];
        this.sent = 0;
        this.tap = false;
        this.pairs = 0;
        this.boosts = 0;
        this.target = undefined;
        this.pose = this.initial();
        this.startTimer = window.setInterval(() => {
          const left = this.startAt - performance.now();
          if (left <= 0) {
            clearInterval(this.startTimer);
            this.countdown = 0;
            this.score = undefined;
            start();
          } else this.countdown = Math.ceil(left / 1000);
          refresh();
        }, 50);
      }
      refresh();
    };
  }
  private initial(): Pose {
    const z = this.sprint ? SPRINT.start : 0;
    return { z, x: 2.6, y: roadY(z, 2.6, false), high: false, speed: 0, spin: 0, done: false };
  }
  private send(data: object) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(data));
  }
  prepare() {
    this.send({ type: 'ready' });
  }
  press() {
    this.tap = true;
  }

  step(r: Race, steer: number, fx: (e: Effect) => void) {
    const s = Math.round(steer * 1000);
    const boost = this.boosts > 0;
    this.samples.push((s + 1000) * 2 + Number(this.tap) + (boost ? TEAM_BOOST_INPUT : 0));
    if (boost) {
      this.boosts--;
      teamBoost(r);
      fx('boost');
    }
    if (this.tap) action(r, fx);
    this.tap = false;
    tick(r, s / 1000, fx);
    if (this.samples.length >= 8 || r.phase !== 'run') {
      this.send({ type: 'input', round: this.round, from: this.sent, steps: this.samples });
      this.sent += this.samples.length;
      this.samples = [];
    }
  }
  update(dt: number) {
    const t = this.target;
    if (!t) return;
    const alpha = 1 - Math.exp(-dt * 20);
    const lag = t.done ? 0 : clamp((performance.now() - this.received) / 1000 + 0.055, 0, 0.15);
    const z = Math.min(this.sprint ? SPRINT.end : FINISH, t.z + t.speed * lag);
    this.pose.z = mix(this.pose.z, z, alpha);
    this.pose.x = mix(this.pose.x, t.x, alpha);
    this.pose.y = mix(this.pose.y, t.y + roadY(z, t.x, t.high) - roadY(t.z, t.x, t.high), alpha);
    this.pose.spin = t.spin;
    this.pose.high = t.high;
    this.pose.done = t.done;
  }
  // Recover short stalls against the common start, without accelerating the solo clock.
  debt(r: Race) {
    return clamp((performance.now() - this.startAt) / 1000 - r.time, 0, 60 * STEP);
  }
  dispose() {
    clearInterval(this.startTimer);
    clearInterval(this.heartbeat);
    this.socket.onclose = this.socket.onmessage = this.socket.onopen = null;
    this.socket.close();
  }
}
