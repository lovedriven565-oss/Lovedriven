import WebSocket from 'ws';
import assert from 'node:assert/strict';
import { newRace, tick, action, TEAM_BOOST_INPUT, teamBoost } from '../src/lanterns/race';
import { STEP } from '../src/lanterns/course';
import { gatePose, sprintGates } from '../src/lanterns/slalom';
const origin = 'http://localhost:8787';
const coop = process.argv.includes('--coop');
const sprint = !process.argv.includes('--full');
const url =
  'ws://localhost:8787/duel/' + (coop ? 'coop' : sprint ? 'bridge' : 'full') + '/' + crypto.randomUUID().replaceAll('-', '');
function client() {
  const ws = new WebSocket(url, { origin });
  const events: any[] = [];
  ws.on('message', (raw) => events.push(JSON.parse(raw.toString())));
  ws.on('close', (code) => events.push({ type: 'close', code }));
  const send = (msg: object) => ws.send(JSON.stringify(msg));
  async function wait(type: string, ms = 6000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const i = events.findIndex((m) => m.type === type);
      if (i >= 0) return events.splice(i, 1)[0];
      await new Promise((r) => setTimeout(r, 10));
    }
    throw Error('Missing ' + type + ' ' + JSON.stringify(events.slice(-3)));
  }
  return { ws, send, wait, events };
}
const a = client();
assert.equal((await a.wait('lobby')).count, 1);
const b = client();
assert.equal((await b.wait('lobby')).count, 2);
assert.equal((await client().wait('close')).code, 4001);
async function start() {
  a.send({ type: 'ready' });
  b.send({ type: 'ready' });
  const m = await a.wait('start');
  assert.deepEqual(m, await b.wait('start'));
  return m;
}
const m = await start();
async function ride(c: typeof a, right: boolean) {
  const r = newRace(sprint);
  r.phase = 'run';
  let n = 0;
  let usedBoosts = 0;
  while (r.phase === 'run') {
    const steps: number[] = [];
    const from = n;
    for (let i = 0; i < 8 && r.phase === 'run'; i++) {
      const gate = sprintGates[r.nextGate];
      const target = coop
        ? gate && gate.z - r.z < 85 ? gatePose(gate, r.high, r.time + (gate.z - r.z) / r.speed).x : -7.4
        : !sprint && r.z < 130 ? 4 : -6.5;
      const steer = coop || right ? Math.round(Math.max(-1, Math.min(1, (target - r.x) * 0.39)) * 1000) : 0;
      const tap = !coop && right && n === 0;
      const boost = coop && c.events.filter((e) => e.type === 'team').length > usedBoosts;
      if (boost) {
        usedBoosts++;
        teamBoost(r);
      }
      if (tap) action(r, () => {});
      tick(r, steer / 1000, () => {});
      steps.push((steer + 1000) * 2 + Number(tap) + (boost ? TEAM_BOOST_INPUT : 0));
      n++;
    }
    await new Promise((res) => setTimeout(res, Math.max(0, m.at + n * STEP * 1000 - Date.now())));
    c.send({ type: 'input', round: m.round, from, steps });
  }
  if (coop) assert.equal(usedBoosts, sprintGates.length);
  if (!sprint && right) assert.ok(r.turns > 0);
  return Math.round(n * STEP * 100);
}
const [own, peer] = await Promise.all([ride(a, true), ride(b, false)]);
if (coop) {
  for (const c of [a, b]) {
    const updates = c.events.filter((e) => e.type === 'team');
    assert.deepEqual(updates.map((e) => e.pairs), [1, 2, 3, 4]);
    assert.ok(updates.every((e) => e.round === m.round));
  }
} else if (sprint) assert.ok(own < peer);
else assert.notEqual(own, peer);
assert.deepEqual(await a.wait('result'), { type: 'result', own, peer });
assert.deepEqual(await b.wait('result'), { type: 'result', own: peer, peer: own });
for (const c of [a, b]) assert.ok(c.events.filter((e) => e.type === 'pose').length > 100);
assert.equal((await start()).round, m.round + 1);
b.ws.close();
assert.equal((await a.wait('close')).code, 4002);
console.log(coop ? 'Co-op passed' : 'Duel passed', { own, peer });
