import assert from 'node:assert/strict';
import { clamp, guide, FORK, roadX, roadY, STEP } from '../src/lanterns/course';
import { gatePose, sprintGates } from '../src/lanterns/slalom';
import { action, canBrace, newRace, riderY, sprintTime, tick } from '../src/lanterns/race';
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
import { launchMode } from '../src/utils/launchMode';
import { advanceTutorialStep, shouldHideCompletedTutorial } from '../src/utils/tutorial';
import type { GhostRun, RunSummary } from '../src/types/game';

const launch=(search:string,hash='',start='',home=true)=>launchMode(new URLSearchParams(search),hash,start,home);
assert.equal(launch(''),'delivery');
assert.equal(launch('?route=long&stats=1'),'delivery');
assert.equal(launch('','','',false),'classic');
assert.equal(launch('?track=lanterns&run=bridge&order=beacon','','',false),'delivery');
assert.equal(launch('?order=beacon&mode=adventure','','',false),'adventure');
assert.equal(launch('?mode=adventure'),'classic');
assert.equal(launch('?order=beacon&mode=journey'),'journey');
assert.equal(launch('?order=beacon&mode=journey','#coop=demo'),'trail');
assert.equal(launch('?order=beacon&mode=adventure','#coop=demo'),'trail');
assert.equal(launch('?track=lanterns&practice=team&order=beacon&mode=adventure'),'trail');
for(const search of ['mode=classic','room=GATE','ref=tg_2','cid=c_12','challenge=abc','startapp=room_GATES','tgWebAppStartParam=c_abc']) {
  assert.equal(launch(search),'classic',search);
}
assert.equal(launch('','','room_GATES'),'classic');
assert.equal(launch('','#tgWebAppStartParam=ref_tg_42'),'classic');
assert.equal(launch('','','beacon'),'delivery');
for(const mode of ['feel=4.1','feel=5','practice=team','beat=34']) {
  assert.equal(launch('track=lanterns&run=bridge&'+mode),'trail');
}
for(const mode of ['duel','coop']) {
  assert.equal(launch('track=lanterns&order=beacon','#'+mode+'='+'a'.repeat(32)),'trail');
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

const restorationValues = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => restorationValues.get(key) ?? null,
    setItem: (key: string, value: string) => restorationValues.set(key, value),
  },
});
const [{ villageState }, { recordKey, readBeaconRestored, createJournal, journeyJournal, journeyKey }] = await Promise.all([
  import('../src/lanterns/beacon/restoration.ts'),
  import('../src/lanterns/beacon/logbook.ts'),
]);
assert.equal(readBeaconRestored(), false, 'empty delivery books keep the village dark');
restorationValues.set(recordKey('standard', 'tg_42'), JSON.stringify({ best: 91.2, runs: 1, stamps: [true] }));
assert.equal(readBeaconRestored(), true, 'a finished delivery restores the village for its owner');

const user=window.Telegram!.WebApp!.initDataUnsafe!.user!;
user.id=43;
assert.equal(readBeaconRestored(),false,'another account starts dark');
restorationValues.set(recordKey('standard','tg_43'),'{');
restorationValues.set(recordKey('long','tg_43'),JSON.stringify({best:92,runs:1}));
assert.equal(readBeaconRestored(),true,'a corrupt short book cannot hide a long delivery');
assert.equal(readBeaconRestored(''),false,'guests do not inherit Telegram progress');
user.id=44;
const village=villageState();
assert.equal(village(true),false);
const journal=createJournal('standard','tg_44',{load:async()=>null,save:async()=>null});
const delivery=(await import('../src/lanterns/order.ts')).newOrder();
delivery.race.time=91;
delivery.lit=true;
await journal.finish(delivery);
assert.equal(village(true),true,'journal write restores an active scene');
user.id=45;
village(false);
assert.equal(village(true),false,'next descent reads the new owner');

const {journeyDriver}=await import('../tests/journeyDriver.ts');
const {newOrder}=await import('../src/lanterns/order.ts');
const expedition=newOrder('standard',0,'journey');
const adventurer=journeyJournal();
assert.equal(adventurer.finish(expedition),false);
assert.equal(adventurer.finish(delivery),false);
assert.equal(village(true),false);
const ride=journeyDriver(false);
expedition.race.phase='run';
for(let n=0;n<20000 && !expedition.lit;n++)ride(expedition);
assert.equal(adventurer.finish(expedition),true);
assert.equal(adventurer.finish(expedition),false);
assert.equal(adventurer.paths,2);
assert.equal(restorationValues.get(recordKey('standard','tg_45')),undefined);
assert.equal(village(true),true,'the real connection restores the scene while the beam is sweeping');
assert.equal(journeyJournal().paths,2);
user.id=46;
assert.equal(readBeaconRestored(),false,'the next Telegram account owns a separate adventure');
restorationValues.set(journeyKey('tg_46'),'99');
assert.equal(readBeaconRestored(),false,'invalid route masks cannot turn on the pier');
Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('Storage disabled');}});
assert.equal(journeyJournal().finish(expedition),true);
assert.equal(journeyJournal().paths,2,'private mode retains the adventure for this account in memory');
user.id=47;
assert.equal(readBeaconRestored(),false);
expedition.practice=true;
assert.equal(journeyJournal().finish(expedition),false);
assert.equal(readBeaconRestored(),false);
console.log('smoke tests passed');
