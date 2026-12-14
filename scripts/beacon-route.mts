import assert from 'node:assert/strict';
import { advance, newOrder, target } from '../src/lanterns/order.ts';
import { clamp, guide, MILL_RAMP, FORK } from '../src/lanterns/course.ts';

for (const mode of ['fast', 'save', 'coast']) {
  const o = newOrder(), r = o.race;
  r.phase = 'run';
  const timeline = [];
  for (let i = 0; i < 18000 && !o.lit; i++) {
    const z = r.z;
    const t = target(o);
    const press = mode === 'fast' || (mode === 'save' && t === 'ice') ? t : null;
    const aim = mode === 'save' && z > 1230 && z < 1410 ? 5 : guide(z + 9);
    const steer = mode === 'coast' ? 0 : clamp((aim-r.x)*.45,-1,1);
    advance(o, steer, !!press, press, () => {});
    for (const point of [MILL_RAMP,1150,1380,FORK.lip,FORK.merge,3170,r.end]) {
      if (z < point && r.z >= point) {
        timeline.push(point+'m/'+r.time.toFixed(2)+'s/'+o.energy);
        if (point === MILL_RAMP) assert.equal(!!r.air, mode !== 'coast');
      }
    }
  }
  console.log(mode, timeline.join(' '), {lit:o.lit, loop:o.loop, high:r.crossed, ice:o.ice, mill:o.mill});
  assert.ok(o.lit);
  assert.equal(o.loop, mode === 'coast');
  assert.equal(r.crossed, mode === 'fast');
  assert.equal(o.mill, mode === 'fast');
}

for (const speed of [38, 50, 65]) {
  const o = newOrder();
  Object.assign(o.race, {phase:'run', speed, z:MILL_RAMP-speed*1.5, x:guide(MILL_RAMP)});
  o.energy = 60;
  assert.equal(target(o), 'ice');
  advance(o, 0, false, 'ice', () => {});
  advance(o, 0, false, 'ice', () => {});
  assert.equal(o.energy, 30);
  const late = newOrder();
  Object.assign(late.race, {phase:'run', speed, z:MILL_RAMP-20});
  late.energy = 60;
  advance(late, 0, false, 'ice', () => {});
  assert.equal(late.energy, 60);
  assert.equal(late.ice, false);
}
