import './home-check.mts';
import assert from 'node:assert/strict';
import { clamp, guide, FORK, roadX, roadY, STEP } from '../src/lanterns/course';
import { gatePose, gates, sprintGates } from '../src/lanterns/slalom';
import { frameP95, nextRunTip, raceMode } from '../src/lanterns/feel';
import { action, canBrace, dragSteer, hint, newRace, riderY, sprintTime, tick } from '../src/lanterns/race';
import { lightRoadX, PURSUIT_ICE_PATCHES } from '../src/lanterns/playground';
import { readFileSync } from 'node:fs';
import {
  PROFILE_SCHEMA_VERSION,
  SLED_SKINS,
  TRACK_CONFIGS,
  buildDailyLeaderboard,
  claimDailyGift,
  createDefaultProfile,
  evaluateMasteryChallenges,
  evaluateVillageRestoration,
  getDailyGiftPreview,
  getCreditableRunRewards,
  getTrackCurveParams,
  normalizeDailyGiftState,
  trackCenterX,
} from '../src/data/gameData';
import { encodeChallengeToken, decodeChallengeToken } from '../src/utils/telegram';
import { advanceTutorialStep, shouldHideCompletedTutorial } from '../src/utils/tutorial';
import type { GhostRun, RunSummary } from '../src/types/game';

// Keep old challenges, multiplayer and full descents out of the solo experiment.
const mode = (params: string, team = false) => raceMode(new URLSearchParams(params), team);
const trial = mode('run=bridge&feel=5');
const guided = mode('run=bridge&feel=5.1');
assert.equal(guided.recordKey(true), 'lanterns-v51-best-bridge');
assert.equal(guided.experiment, true);
assert.equal(guided.links, false);
assert.equal(mode('run=bridge&feel=5.1', true).feel, '4.1');
assert.equal(mode('feel=5.1').feel, '4.1');
assert.equal(frameP95([]), 0);
assert.equal(frameP95([85, 24, ...Array(18).fill(16)]), 24);
assert.match(nextRunTip(newRace(true)), /Искрой/);
assert.equal(trial.recordKey(true), 'lanterns-v5-best-bridge');
assert.equal(mode('run=bridge&feel=4.1').recordKey(true), 'lanterns-v41-best-bridge');
assert.equal(mode('beat=14').recordKey(true), 'lanterns-best-bridge');
assert.equal(mode('feel=3').recordKey(false), 'lanterns-v3-best-full');
assert.equal(mode('feel=2').recordKey(false), 'lanterns-v2-best-full');
assert.equal(mode('feel=5').feel, '4.1');
assert.equal(mode('run=bridge&feel=5', true).links, true);
assert.equal(mode('run=bridge&feel=5&beat=14').feel, '5');

// The winter outing rewards precision on both paths and always lets the player get home.
const outing = mode('run=bridge&feel=5.2');
assert.equal(outing.feel, '5.2');
assert.equal(mode('run=bridge&feel=5.2', true).feel, '4.1');
assert.equal(mode('feel=5.2').feel, '4.1');
for (const route of ['forest', 'bridge', 'idle']) {
  const high = route === 'bridge';
  const r = newRace(true, outing.classic, outing.slalom, outing.links, '5.2');
  r.phase = 'run';
  const effects: string[] = [];
  const emit = (event: string) => effects.push(event);
  while (r.phase === 'run' && r.time < 75) {
    const gate = sprintGates[r.nextGate];
    let x = gate ? gatePose(gate, high, r.time).x : 0;
    if (r.z > 1612 && r.z < 1920) x = high ? -6.5 : 6;
    if (canBrace(r)) action(r, emit);
    tick(r, route === 'idle' ? 0 : clamp((x-r.x)*0.39,-1,1), emit);
  }
  assert.equal(r.phase, 'arrival');
  assert.equal(r.crossed, high);
  assert.equal(r.gatesHit, route === 'idle' ? 0 : 4);
  assert.equal(r.landings, Number(high));
  assert.ok(r.time > 35 && r.time < 60);
  assert.equal(effects.filter(e => e === 'finish').length, 1);
  for (let i=0; i<3/STEP; i++) tick(r, 0, emit);
  assert.equal(r.phase, 'result');
}

// One-finger variant: no taps, no auto-pilot and no lateral correction after a drag.
const glide = mode('run=bridge&feel=5.3');
assert.equal(glide.glide, true);
assert.equal(mode('run=bridge&feel=5.3', true).glide, false);
assert.equal(mode('feel=5.3').glide, false);
for (const route of ['forest', 'bridge', 'idle']) {
  const high = route === 'bridge';
  const r = newRace(true, glide.classic, glide.slalom, glide.links, '5.3');
  r.phase = 'run';
  while (r.phase === 'run' && r.time < 45) {
    const target = r.z < 1616 ? -8 : r.z < 1690 ? null
      : r.z < 2030 ? (high ? -6.5 : 8) : r.z < 2190 ? (high ? -4.7 : 2) : 5;
    const steer = route === 'idle' || target === null ? 0 : dragSteer(r, target);
    tick(r, steer, () => {});
    if (r.z < 1580) assert.ok(r.x >= -8.1);
    assert.ok(!hint(r).includes('Жми'));
  }
  assert.equal(r.phase, 'arrival');
  assert.equal(r.crossed, high);
  assert.equal(r.landings, Number(high));
  if (route === 'idle') assert.ok(r.gatesHit <= 1); // The moving forest gate can cross the centre.
  else assert.equal(r.gatesHit, 4);
  assert.ok(r.time >= 28 && r.time < 36);
}

const outing54 = mode('run=bridge&feel=5.4');
assert.equal(outing54.outing, '5.4');
assert.notEqual(outing54.recordKey(true), glide.recordKey(true));
assert.equal(mode('run=bridge&feel=5.4', true).outing, undefined);
assert.equal(mode('feel=5.4').outing, undefined);
const outing55 = mode('run=bridge&feel=5.5');
assert.equal(outing55.outing, '5.5');
assert.equal(mode('run=bridge&feel=5.5', true).outing, undefined);
assert.notEqual(outing55.recordKey(true), outing54.recordKey(true));
const outing56 = mode('run=bridge&feel=5.6');
assert.equal(outing56.outing, '5.6');
assert.equal(mode('run=bridge&feel=5.6', true).outing, undefined);
assert.equal(mode('feel=5.6').outing, undefined);
assert.notEqual(outing56.recordKey(true), outing55.recordKey(true));
for (const outing of [outing54, outing55, outing56]) {
  for (const route of ['forest', 'bridge', 'miss', 'idle']) {
    const high = route === 'bridge';
    const r = newRace(true, outing.classic, outing.slalom, outing.links, outing.outing);
    r.phase = 'run';
    let flight = 0;
    let peak = 0;
    while (r.phase === 'run' && r.time < 40) {
      const ramp = high || (route === 'miss' && r.z < FORK.lip + 2);
      const target = r.z < 1630 ? -8 : r.z < 2030 ? (ramp ? -6.5 : 8) : r.z < 2190 ? (high ? -4.7 : 2) : 5;
      const held = route !== 'idle';
      const y = riderY(r);
      tick(r, held ? dragSteer(r, target) : 0, () => {}, held);
      if (held && r.z > 1570 && r.z < 1610) assert.ok(Math.abs(r.x + 8) < 0.1);
      if (r.z >= FORK.lip && r.z <= FORK.deck + 10) assert.ok(Math.abs(riderY(r) - y) < 0.2);
      if (r.air) {
        flight += STEP;
        const t = (r.z - r.lip) / r.jumpLength;
        const start = roadY(r.lip, guide(r.lip), false);
        const end = roadY(r.lip + r.jumpLength, r.x, true);
        peak = Math.max(peak, riderY(r) - (start + (end - start) * t));
      }
    }
    assert.equal(r.phase, 'arrival');
    assert.equal(r.crossed, high);
    assert.equal(r.landings, Number(high));
    if (high || route === 'miss') {
      if (outing === outing56) assert.ok(flight > 2 && flight < 2.3);
      else assert.ok(flight > 2.3 && flight < 2.55);
      assert.ok(peak > 4 && peak < 4.5);
      assert.ok(r.lip + r.jumpLength >= FORK.deck);
    } else assert.equal(flight, 0);
    if (route === 'idle') assert.ok(r.gatesHit <= 1);
    if (high || route === 'forest') {
      assert.equal(r.gatesHit, 4);
      if (outing === outing56) assert.ok(r.time >= 20 && r.time < 23);
      else assert.ok(r.time >= 28 && r.time < 30);
    }
  }
}

// Switching from the far left at the end of the cue must still reach the ramp.
const lateTurn = newRace(true, false, true, false, '5.6');
lateTurn.phase = 'run';
let sawFork = false;
let committed = false;
while (lateTurn.phase === 'run' && lateTurn.time < 30) {
  const cue = hint(lateTurn).includes('мост справа');
  if (cue) sawFork = true;
  if (sawFork && !cue) committed = true;
  const target = lateTurn.z < 1630 ? -8 : committed ? -6.5 : 8;
  tick(lateTurn, dragSteer(lateTurn, target), () => {}, true);
}
assert.ok(committed && lateTurn.crossed);

// Identical line and release, stronger reward in the new solo variant.
function carveSpeed(version: '5.4' | '5.5') {
  const r = newRace(true, false, true, false, version);
  r.phase = 'run';
  while (r.z < 1640 && r.time < 10) {
    const held = r.z < 1616;
    tick(r, held ? dragSteer(r, -8) : 0, () => {}, held);
  }
  assert.equal(r.perfects, 1);
  return r.speed;
}
assert.ok(carveSpeed('5.5') > carveSpeed('5.4'));

for (const bridge of [true, false]) {
  const r = newRace(true, trial.classic, trial.slalom, trial.links);
  r.phase = 'run';
  const events: string[] = [];
  const emit = (event: string) => events.push(event);
  let forkCue = 0;
  let released = false;
  assert.equal(hint(r, trial.experiment), 'На правый борт');
  while (r.phase === 'run' && r.time < 30) {
    const tip = hint(r, trial.experiment);
    if (tip === 'Отпусти палец!') released = true;
    if (tip === 'Объезд слева · мост справа') forkCue += STEP;
    const target = bridge ? -6.5 : 5;
    const steer = r.z >= 1690 ? clamp((target - r.x) * .39, -1, 1)
      : released ? 0 : clamp((-8.5 - r.x) * .39, -1, 1);
    if (canBrace(r)) action(r, emit);
    tick(r, steer, emit);
    assert.equal(r.turnDir, 0);
  }
  assert.equal(r.phase, 'arrival');
  assert.equal(r.perfects, 1);
  assert.ok(forkCue > 1.5);
  assert.ok(events.includes('carve'));
  assert.equal(r.crossed, bridge);
  assert.equal(r.landings, Number(bridge));
  assert.match(nextRunTip(r), bridge ? /мягкая посадка/ : /фонарями/);
  if (bridge) assert.doesNotMatch(nextRunTip({ ...r, tricks: 1 }), /добавить сальто/);
}

// Cover both physical lanes, including a change of mind in midair at the fork.
function rideTrail(sprint: boolean, route: 'guided' | 'bypass' | 'miss') {
  const race = newRace(sprint);
  race.phase = 'run';
  const effects: string[] = [];
  const record = (effect: string) => effects.push(effect);
  for (let i = 0; i < 100 / STEP && race.phase === 'run'; i++) {
    const y = riderY(race);
    const x = roadX(race.z, race.x, race.high);
    let steer = clamp((guide(race.z + 6) - race.x) * 0.39, -1, 1);
    if (route === 'bypass') steer = 0;
    if (route === 'miss' && race.z > FORK.lip) steer = 1;
    if (race.air && !race.flips) action(race, record);
    tick(race, steer, record);
    assert.ok(Math.abs(riderY(race) - y) < 0.6, 'continuous jump and landing height');
    assert.ok(Math.abs(roadX(race.z, race.x, race.high) - x) < 0.7, 'continuous lateral position');
  }
  assert.equal(race.z, race.end);
  assert.equal(race.crossed, route === 'guided');
  assert.equal(effects.filter(effect => effect === 'finish').length, 1);
  for (let i = 0; i < 4 / STEP; i++) tick(race, 0, record);
  assert.equal(race.phase, 'result');
  return race;
}

for (const route of ['bridge','lower','right','idle','classic']){
 const r=newRace(true,false,route!=='classic')
 r.phase='run'
 const effects:string[]=[]
 const effect=(e:string)=>effects.push(e)
 while(r.phase==='run'){
  const gate=sprintGates[r.nextGate]
  let aim=gate?gatePose(gate,route!=='lower',r.time).x:0
  if(r.z>1612&&r.z<1891)aim=route==='lower'?5:-6.5
  if(route==='idle')aim=0
  if(route==='right')aim=-6.5
  if(route==='bridge'&&canBrace(r))action(r,effect)
  tick(r,clamp((aim-r.x)*.39,-1,1),effect)
 }

 if (route === 'bridge' || route === 'lower') {
   assert.equal(r.gatesHit, 4);
   assert.equal(r.longest, 4);
   assert.ok(r.turns >= 1, route);
   assert.equal(r.crossed, route === 'bridge');
   assert.equal(r.landings, route === 'bridge' ? 1 : 0);
   assert.equal(effects.filter(e => e === 'chain').length, 1);
 } else {
   assert.ok(!effects.includes('chain'));
   if (route === 'classic') assert.equal(r.gatesHit, 0);
   else assert.ok(r.time > sprintTime);
 }
}

// Approach the first gate, then vary only the timing of the change of edge.
function firstTurn(delay: number, hold: number, links = true) {
  const race = newRace(false, false, true, links);
  race.phase = 'run';
  while (race.z < 130) tick(race, clamp((4 - race.x) * .39, -1, 1), () => {});
  assert.equal(race.gatesHit, 1);
  for (let i = 0; i < 1.2 / STEP; i++) {
    tick(race, i * STEP >= delay && i * STEP < delay + hold ? -1 : 0, () => {});
  }
  return race;
}
const linked = firstTurn(.3, .45);
assert.equal(linked.turns, 1);
assert.equal(firstTurn(.3, .04).turns, 0);
assert.equal(firstTurn(1, .45).turns, 0);
assert.equal(firstTurn(.3, .45, false).turns, 0);
assert.ok(linked.z > firstTurn(.3, .45, false).z + 2);

// Profile continuity, both forest routes and the landing under the glacier.
for (const followFox of [true, false]) {
  const race = newRace(false);
  race.phase = 'run';
  for (let step = 0; race.phase === 'run' && step < 100 / STEP; step++) {
    const y = riderY(race);
    const target = followFox && race.z > 720 && race.z < 970 ? -7.6 : guide(race.z + 9);
    if (!race.air || canBrace(race)) action(race, () => {});
    tick(race, clamp((target - race.x) * 0.39, -1, 1), () => {});
    assert.ok(Math.abs(riderY(race) - y) < 0.6);
    if (race.air) assert.ok(riderY(race) >= roadY(race.z, race.x, race.high) - 0.01);
  }
  assert.equal(race.phase, 'arrival');
  assert.equal(race.foundFox, followFox);
  assert.equal(race.foxMeters >= 78, followFox);
}

const guidedTrail = rideTrail(false, 'guided');
assert.equal(guidedTrail.banksWon, 5);
assert.equal(guidedTrail.perfects, 5);

// Simulate a finger held high on the bank, then lifted at a chosen distance.
function releaseOnBridge(releaseAt: number, classic = false) {
  const r = newRace(true, classic);
  r.phase = 'run';
  let cue = false;
  while (r.z < 1770) {
    cue ||= r.releaseWindow;
    const steer = r.z < releaseAt ? clamp((-9 - r.x) * 0.39, -1, 1) : 0;
    tick(r, steer, () => {});
  }
  return { r, cue };
}
const timed = releaseOnBridge(1640);
assert.ok(timed.cue);
assert.equal(timed.r.perfects, 1);
assert.equal(releaseOnBridge(1595).r.perfects, 0);
assert.equal(releaseOnBridge(1710).r.perfects, 0);
assert.equal(releaseOnBridge(Infinity).r.banksWon, 0);
const original = releaseOnBridge(1640, true);
assert.equal(original.cue, false);
assert.equal(original.r.perfects, 0);
assert.ok(timed.r.time < original.r.time);

assert.equal(guidedTrail.tricks, 7);
assert.ok(guidedTrail.split > 0 && guidedTrail.split < guidedTrail.time);
assert.ok(rideTrail(true, 'guided').time < sprintTime);
assert.ok(rideTrail(true, 'bypass').time > sprintTime);
assert.equal(rideTrail(true, 'miss').tricks, 1);

assert.equal(createDefaultProfile({ id: 'tg_test', name: 'Тест', handle: '@test' }).schemaVersion, PROFILE_SCHEMA_VERSION);

for (const [id, track] of Object.entries(TRACK_CONFIGS)) {
  assert.ok(track.length > 3000, `${id} has a race-length track`);
  assert.ok(track.zoneCutoffs[0] > 0.2 && track.zoneCutoffs[0] < track.zoneCutoffs[1], `${id} zone order`);
  assert.ok(track.zoneCutoffs[1] < 0.9, `${id} leaves a village finale`);
}

for (const skin of Object.values(SLED_SKINS)) {
  assert.ok(skin.personality.length >= 20, `${skin.id} has a personality`);
  assert.ok(skin.trailLabel.length >= 5, `${skin.id} names its trail`);
  assert.ok(Number.isInteger(skin.trailColor) && skin.trailColor >= 0 && skin.trailColor <= 0xffffff, `${skin.id} trail color`);
}

assert.deepEqual(normalizeDailyGiftState(undefined), { lastClaimDate: '', streak: 0 });
const firstGift = claimDailyGift(createDefaultProfile({ id: 'tg_test', name: 'Тест', handle: '@test' }).dailyGift, '2026-12-10');
assert.equal(firstGift.alreadyClaimed, false);
assert.equal(firstGift.state.streak, 1);
assert.equal(firstGift.reward.frost, 70);
const secondGift = claimDailyGift(firstGift.state, '2026-12-11');
assert.equal(secondGift.state.streak, 2);
assert.equal(secondGift.reward.frost, 90);
const thirdGift = claimDailyGift(secondGift.state, '2026-12-12');
assert.equal(thirdGift.state.streak, 3);
assert.equal(thirdGift.reward.crystals, 2);
const duplicateGift = claimDailyGift(thirdGift.state, '2026-12-12');
assert.equal(duplicateGift.alreadyClaimed, true);
assert.equal(duplicateGift.reward.frost, 0);
assert.deepEqual(getDailyGiftPreview(thirdGift.state, '2026-12-12').claimed, true);

assert.deepEqual(evaluateMasteryChallenges({ canyonTouches: 0, bestNearMissStreak: 3, perfectLandings: 1 }), [
  'canyon_clean',
  'near_miss_streak',
  'perfect_landing',
]);
assert.deepEqual(evaluateMasteryChallenges({ canyonTouches: 2, bestNearMissStreak: 1, perfectLandings: 0 }), []);

assert.deepEqual(
  getCreditableRunRewards({ isOnlineDuel: true, frostTotal: 500, crystalsEarned: 8 }),
  { frost: 0, crystals: 0 },
  'friendly duels do not mint currency'
);
assert.deepEqual(
  getCreditableRunRewards({ isOnlineDuel: false, frostTotal: 500, crystalsEarned: 8 }),
  { frost: 500, crystals: 8 },
  'solo league runs mint currency'
);




const idleTutorial = { playerX: 0, iceRutMeters: 0, tricksDone: 0, nitroActivations: 0 };
assert.equal(advanceTutorialStep('steer', idleTutorial), 'steer');
assert.equal(advanceTutorialStep('steer', { ...idleTutorial, playerX: 2.3 }), 'rut');
assert.equal(advanceTutorialStep('rut', { ...idleTutorial, iceRutMeters: 4 }), 'trick');
assert.equal(
  advanceTutorialStep('rut', { ...idleTutorial, iceRutMeters: 8 }, { iceRutMeters: 6, tricksDone: 0, nitroActivations: 0 }),
  'rut'
);
assert.equal(
  advanceTutorialStep('rut', { ...idleTutorial, iceRutMeters: 10 }, { iceRutMeters: 6, tricksDone: 0, nitroActivations: 0 }),
  'trick'
);
assert.equal(advanceTutorialStep('trick', { ...idleTutorial, tricksDone: 1 }), 'nitro');
assert.equal(
  advanceTutorialStep('trick', { ...idleTutorial, tricksDone: 1 }, { iceRutMeters: 0, tricksDone: 1, nitroActivations: 0 }),
  'trick'
);
assert.equal(advanceTutorialStep('nitro', { ...idleTutorial, nitroActivations: 1 }), 'done');
assert.equal(
  advanceTutorialStep('nitro', { ...idleTutorial, nitroActivations: 1 }, { iceRutMeters: 0, tricksDone: 0, nitroActivations: 1 }),
  'nitro'
);
assert.equal(shouldHideCompletedTutorial(10, 12.3), false);
assert.equal(shouldHideCompletedTutorial(10, 12.5), true);

const summaryGhost: GhostRun = {
  id: 'summary_ghost',
  racerName: 'Тест',
  handle: '@test',
  skinId: 'classic_wood',
  finishTime: 60,
  seed: 'unitseed',
  trackId: 'glacier',
  samples: Array.from({ length: 8 }, (_, index) => ({ t: index, z: index * 100, x: 0, roll: 0 })),
};
function makeRunSummary(overrides: Partial<RunSummary>): RunSummary {
  return {
    trackId: 'glacier',
    finishTime: 60,
    isNewBest: false,
    previousBest: null,
    rankPosition: 1,
    totalRacers: 1,
    frostBase: 100,
    frostSquadBonus: 0,
    frostTotal: 100,
    crystalsEarned: 0,
    iceRutMeters: 0,
    tricksDone: 0,
    overtakes: 0,
    ghostSlipstreamOvertakes: 0,
    crashCount: 0,
    nearMissCount: 0,
    canyonTouches: 0,
    bestNearMissStreak: 0,
    perfectLandings: 0,
    maxSpeedKmh: 80,
    peakCombo: 1,
    beatFriendName: null,
    recordedGhost: summaryGhost,
    ...overrides,
  };
}
const restorationProfile = createDefaultProfile({ id: 'tg_test', name: 'Тест', handle: '@test' });
const duelRestores = evaluateVillageRestoration(
  restorationProfile,
  makeRunSummary({ isOnlineDuel: true, isNewBest: true, finishTime: 40 })
).map((node) => node.id);
assert.equal(duelRestores.includes('resident_returns'), false, 'friendly duel does not unlock record resident');
const soloRestores = evaluateVillageRestoration(
  restorationProfile,
  makeRunSummary({ isOnlineDuel: false, isNewBest: true, finishTime: 40 })
).map((node) => node.id);
assert.equal(soloRestores.includes('resident_returns'), true, 'solo record unlocks record resident');

const unverifiedLeaderboardProfile = {
  ...restorationProfile,
  bestTime: 30,
  bestTimes: { ...restorationProfile.bestTimes, glacier: 30 },
};
assert.equal(
  buildDailyLeaderboard(unverifiedLeaderboardProfile).some((entry) => entry.isPlayer),
  false,
  'unprovenanced legacy best does not enter leaderboard'
);
const verifiedLeaderboardProfile = {
  ...unverifiedLeaderboardProfile,
  verifiedBestTime: 30,
  verifiedBestTimes: { ...restorationProfile.verifiedBestTimes, glacier: 30 },
};
assert.equal(
  buildDailyLeaderboard(verifiedLeaderboardProfile).some((entry) => entry.isPlayer),
  true,
  'verified solo best enters leaderboard'
);

const curveA = getTrackCurveParams('daily-seed', 'glacier');
const curveA2 = getTrackCurveParams('daily-seed', 'glacier');
const curveB = getTrackCurveParams('other-seed', 'glacier');
assert.equal(trackCenterX(500, curveA), trackCenterX(500, curveA2), 'track curve deterministic');
assert.notEqual(trackCenterX(500, curveA), trackCenterX(500, curveB), 'different seeds diverge');

const samples = Array.from({ length: 40 }, (_, index) => ({
  t: index * 0.25,
  z: index * 96,
  x: Math.sin(index) * 4,
  roll: Math.cos(index) * 0.2,
}));
const ghost: GhostRun = {
  id: 'unit_ghost',
  racerName: 'Кира Вьюга',
  handle: '@kira',
  creatorId: 'tg_42',
  skinId: 'arctic_carbon',
  finishTime: 58.2,
  seed: 'unitseed',
  trackId: 'glacier',
  samples,
};
const decoded = decodeChallengeToken(encodeChallengeToken(ghost));
assert.ok(decoded, 'challenge token decodes');
assert.equal(decoded.racerName, ghost.racerName);
assert.equal(decoded.finishTime, 58.2);
assert.equal(decoded.trackId, 'glacier');
assert.ok(decoded.samples.length >= 8, 'challenge token keeps enough samples');

const glbSource = readFileSync(new URL('../src/engine/glbAssets.ts', import.meta.url), 'utf8');
assert.equal(glbSource.includes("import { GLTFLoader }"), false, 'GLTFLoader is lazy-loaded');
assert.equal(glbSource.includes("import { MeshoptDecoder }"), false, 'MeshoptDecoder is lazy-loaded');

const fontsCss = readFileSync(new URL('../public/fonts/fonts.css', import.meta.url), 'utf8');
assert.equal(fontsCss.includes('fonts.gstatic.com'), false, 'fonts are self-hosted');
for (const match of fontsCss.matchAll(/url\((\/fonts\/[^)]+)\)/g)) {
  readFileSync(new URL(`../public${match[1]}`, import.meta.url));
}

const png = readFileSync(new URL('../public/story-card.png', import.meta.url));
assert.equal(png.subarray(1, 4).toString(), 'PNG');
assert.equal(png.readUInt32BE(16), 1080, 'story PNG width');
assert.equal(png.readUInt32BE(20), 1920, 'story PNG height');

const storyCalls: unknown[] = [];
(globalThis as any).window = {
  location: { origin: 'https://ice.example' },
  Telegram: {
    WebApp: {
      version: '8.0',
      isVersionAtLeast: () => true,
      shareToStory: (...args: unknown[]) => storyCalls.push(args),
      initDataUnsafe: { user: { id: 42, is_premium: false } },
    },
  },
};
const telegram = await import('../src/utils/telegram.ts');
assert.equal(telegram.canShareToStory(), true, 'supported Telegram users can share result stories');
assert.equal(
  telegram.shareResultToStory({ trackName: 'Золотой ледник', finishTime: 58.2, challengeUrl: 'https://t.me/app?startapp=c_abc' }),
  true
);
const [freeMediaUrl, freeParams] = storyCalls[0] as [string, { text?: string; widget_link?: { url?: string } }];
assert.ok(freeMediaUrl.endsWith('/story-card.png'), 'free stories use unlinked PNG media');
assert.ok(freeParams.text?.includes('58.20'), 'story caption carries result');
assert.equal(freeParams.widget_link, undefined, 'free stories omit the premium-only link widget');
window.Telegram!.WebApp!.initDataUnsafe!.user!.is_premium = true;
assert.equal(
  telegram.shareResultToStory({ trackName: 'Золотой ледник', finishTime: 58.2, challengeUrl: 'https://t.me/app?startapp=c_abc' }),
  true
);
const [mediaUrl, params] = storyCalls[1] as [string, { text?: string; widget_link?: { url?: string } }];
assert.ok(mediaUrl.endsWith('/story-card-linked.png'), 'premium stories use linked PNG media');
assert.equal(params.widget_link?.url, 'https://t.me/app?startapp=c_abc');

// Experimental mechanics playground: explicit opt-in, quick starts and deterministic stand outcomes.
const playground = mode('run=home&feel=5.7&mechanics=playground&stand=b');
assert.equal(playground.playground.enabled, true);
assert.equal(playground.playground.quickStand, 'pursuit');
assert.equal(playground.playground.startZ, 2180);
assert.equal(mode('run=home&feel=5.7').playground.enabled, false, 'ordinary home run stays clean');
assert.equal(mode('run=home&feel=5.7&mechanics=playground', true).playground.enabled, false, 'multiplayer never enters playground');
for (const [name, key] of [['train', 'train'], ['pursuit', 'pursuit'], ['avalanche', 'avalanche'], ['finale', 'finale']] as const) {
  const isolated = mode(`run=home&feel=5.7&mechanics=${name}`).playground;
  assert.equal(isolated.enabled, true);
  for (const other of ['train', 'pursuit', 'avalanche', 'finale'] as const) {
    assert.equal(isolated[other], other === key, `${name} stand stays isolated`);
  }
}
{
  const quick = newRace(false, playground.classic, playground.slalom, playground.links, playground.outing, playground.playground);
  assert.equal(quick.z, 2180);
  assert.equal(quick.playground?.pursuit?.started, false, 'quick start begins just before the pursuit warning');
  assert.equal(quick.playground?.train?.passengers[0].missed, true, 'quick start skips earlier train pickups');
  assert.equal(quick.gateCount, gates.filter((gate) => gate.z >= quick.z).length, 'quick start counts only remaining tree lights');
  assert.equal(newRace(false, playground.classic, playground.slalom, playground.links, playground.outing).gateCount, gates.length, 'ordinary home runs still count every tree light');
  assert.equal(newRace(false, playground.classic, playground.slalom, playground.links, playground.outing).playground, null);
}
function playgroundRace(stand: 'a' | 'b' | 'c' | 'd') {
  const settings = mode(`run=home&feel=5.7&mechanics=playground&stand=${stand}`);
  const r = newRace(false, settings.classic, settings.slalom, settings.links, settings.outing, settings.playground);
  r.phase = 'run';
  return r;
}
{
  const r = playgroundRace('a');
  r.z = 2249.9;
  r.speed = 42;
  r.gatesHit = 7;
  r.perfects = 2;
  r.landings = 3;
  tick(r, 0, () => {}, true);
  assert.equal(r.playground?.pursuit?.started, true, 'pursuit starts in a full playground run');
  assert.equal(r.playground?.pursuit?.lastGatesHit, 7, 'pursuit ignores gates earned before its stand');
  assert.ok((r.playground?.pursuit?.distance ?? 99) < 40, 'earlier sections do not inflate the pursuit lead');
  r.z = 2919.9;
  r.speed = 42;
  r.gatesHit = 12;
  r.perfects = 4;
  r.landings = 5;
  tick(r, 0, () => {}, true);
  assert.equal(r.playground?.avalanche?.started, true, 'avalanche starts in a full playground run');
  assert.equal(r.playground?.avalanche?.lastGatesHit, 12, 'avalanche ignores gates earned before its stand');
  assert.ok((r.playground?.avalanche?.distance ?? 99) < 32, 'earlier sections do not inflate the avalanche lead');
}
{
  const r = playgroundRace('a');
  while (r.z < 650 && r.time < 25) {
    const target = r.z < 285 ? -1.5 : r.z < 630 ? -10.05 : -6;
    tick(r, dragSteer(r, target), () => {}, true);
  }
  assert.ok((r.playground?.train?.pickups ?? 0) >= 1, 'train pickup is reachable');
  assert.ok((r.playground?.train?.losses ?? 0) >= 1, 'hitting a hazard visibly costs a tail link');
}
function driveHome(r: ReturnType<typeof playgroundRace>, untilZ: number, idle = false) {
  const line: Array<[number, number]> = [[2180,-5],[2330,3.7],[2440,5],[2600,-6.9],[2825,8],[3000,-2.8],[3270,-8],[3435,6.4],[3490,4.1],[3548,2],[3570,1.9]];
  while (r.phase === 'run' && r.z < untilZ && r.time < 80) {
    const target = r.playground?.finale?.gliding
      ? lightRoadX(r.z + 34)
      : line.find(([z]) => z > r.z)?.[1] ?? 0;
    tick(r, idle ? 0 : dragSteer(r, target), () => {}, true);
  }
}
{
  const sideEntry = playgroundRace('b');
  driveHome(sideEntry, 2255);
  const pursuit = sideEntry.playground?.pursuit;
  assert.equal(pursuit?.started, true, 'thin-ice regression setup reaches the pursuit');
  if (pursuit) {
    const patch = PURSUIT_ICE_PATCHES[0];
    sideEntry.z = 2450;
    sideEntry.x = patch.x;
    pursuit.distance = 40;
    pursuit.pursuerZ = 2410;
    pursuit.pursuerX = patch.x;
    pursuit.patches[0].pursuerSprung = false;
  }
  tick(sideEntry, 0, () => {}, true);
  assert.equal(sideEntry.playground?.pursuit?.patches[0].pursuerSprung, true, 'thin ice triggers when the pursuer enters from the side');
}
{
  const good = playgroundRace('b');
  driveHome(good, 2925);
  assert.equal(good.playground?.pursuit?.catches, 0, 'clean pursuit line avoids the catcher');
  assert.match(good.playground?.pursuit?.result ?? '', /перехитрен|удалось/i);
  const bad = playgroundRace('b');
  driveHome(bad, 2925, true);
  assert.ok((bad.playground?.pursuit?.catches ?? 0) >= 1, 'passive driving lets the pursuer catch up');
}
{
  const close = playgroundRace('c');
  driveHome(close, 2921);
  const avalanche = close.playground?.avalanche;
  assert.equal(avalanche?.started, true, 'avalanche regression setup reaches the stand');
  if (avalanche) {
    avalanche.distance = 1.5;
    avalanche.warningCooldown = 1.5;
  }
  tick(close, 0, () => {}, true);
  assert.equal(close.playground?.avalanche?.whiteouts, 1, 'fresh proximity warning does not suppress an avalanche catch');
}
{
  const good = playgroundRace('c');
  driveHome(good, 3425);
  const bad = playgroundRace('c');
  driveHome(bad, 3425, true);
  assert.ok((bad.playground?.avalanche?.distance ?? 99) < (good.playground?.avalanche?.distance ?? 0), 'avalanche punishes a passive line');
  assert.notEqual(good.playground?.avalanche?.result, '', 'avalanche stand produces a readable result');
}
{
  const r = playgroundRace('d');
  driveHome(r, 3848);
  assert.ok((r.playground?.finale?.hits ?? 0) >= 2, 'finale resonators are reachable');
  assert.equal(r.playground?.finale?.glideUsed, true, 'charged finale starts the light-road glide');
  assert.equal(r.playground?.finale?.glideEnded, false, 'following the light road can hold the upper line');
  assert.match(r.playground?.finale?.result ?? '', /полностью/);
}

console.log('smoke tests passed');
