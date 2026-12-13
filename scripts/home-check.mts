import assert from 'node:assert/strict';
import { jumps, FORK, STEP } from '../src/lanterns/course';
import { gates } from '../src/lanterns/slalom';
import { raceMode } from '../src/lanterns/feel';
import { dragSteer, newRace, tick, riderY } from '../src/lanterns/race';

const query = new URLSearchParams('run=home&feel=5.7');
const home = raceMode(query, false);
assert.equal(home.outing, '5.7');
assert.equal(home.links, false);
assert.equal(raceMode(query, true).feel, '4.1');
for (const q of ['run=bridge&feel=5.7','run=home&feel=5.6','feel=5.7','run=home']) {
  assert.equal(raceMode(new URLSearchParams(q), false).outing, undefined);
}
for (const route of ['bridge','forest','miss','idle']) {
  const high = route === 'bridge';
  const r = newRace(false, home.classic, home.slalom, home.links, home.outing);
  assert.equal(r.z, 0);
  assert.equal(r.speed, 31);
  assert.equal(r.gateCount, 19);
  r.phase = 'run';
  const flights: number[] = [];
  const line = [[130,4],[270,-3],[460,5],[664,-8],[890,4],[1106,8],[1380,-5],
    [1612,-8],[2000,high ? -7 : 8],[2140,high ? -4.7 : 2],[2440,5],[2600,-5],
    [2825,8],[3030,-3],[3270,-8],[3450,6],[3570,2],[3740,-4],[3840,4]];
  while (r.phase === 'run' && r.time < 120) {
    const target = line.find(([z]) => z > r.z)?.[1] ?? 0;
    const held = route !== 'idle' && !(route === 'miss' && r.z < 150);
    const y = riderY(r);
    tick(r, held ? dragSteer(r, target) : 0, e => {
      if (e === 'jump') flights.push(r.lip);
    }, held);
    assert.ok(Math.abs(riderY(r) - y) < 0.4, 'Height step at ' + r.z);
  }
  assert.equal(r.phase, 'arrival');
  assert.equal(r.z, 3900);
  assert.equal(r.nextGate, gates.length);
  assert.equal(r.crossed, high);
  assert.ok(r.time >= 90 && r.time <= 110);
  if (route !== 'idle') {
    assert.equal(r.gatesHit, gates.length - Number(route === 'miss'));
    assert.deepEqual(flights, jumps.filter(z => high || z !== FORK.lip));
    assert.equal(r.landings, flights.length);
  } else assert.ok(r.gatesHit < gates.length);
  for (let i = 0; i < 3 / STEP; i++) tick(r, 0, () => {});
  assert.equal(r.phase, 'result');
  console.log('Home', route, r.time.toFixed(2), r.gatesHit + '/' + r.gateCount);
}
