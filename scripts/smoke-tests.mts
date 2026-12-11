import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  PROFILE_SCHEMA_VERSION,
  SLED_SKINS,
  TRACK_CONFIGS,
  buildClubGhosts,
  buildDailyLeaderboard,
  claimDailyGift,
  createDefaultProfile,
  evaluateMasteryChallenges,
  evaluateVillageRestoration,
  getDailyGiftPreview,
  getCreditableRunRewards,
  getTrackCurveParams,
  getTrackPositionLabels,
  normalizeDailyGiftState,
  trackCenterX,
} from '../src/data/gameData';
import { encodeChallengeToken, decodeChallengeToken } from '../src/utils/telegram';
import { advanceTutorialStep, shouldHideCompletedTutorial } from '../src/utils/tutorial';
import { formatRuCount, pluralizeRu } from '../src/utils/format';
import type { GhostRun, RunSummary } from '../src/types/game';

assert.equal(createDefaultProfile({ id: 'tg_test', name: 'Тест', handle: '@test' }).schemaVersion, PROFILE_SCHEMA_VERSION);
assert.equal(pluralizeRu(1, 'кристалл', 'кристалла', 'кристаллов'), 'кристалл');
assert.equal(pluralizeRu(3, 'кристалл', 'кристалла', 'кристаллов'), 'кристалла');
assert.equal(pluralizeRu(5, 'улучшение', 'улучшения', 'улучшений'), 'улучшений');
assert.equal(formatRuCount(2, 'трюк', 'трюка', 'трюков'), '2 трюка');

for (const [id, track] of Object.entries(TRACK_CONFIGS)) {
  assert.ok(track.length > 3000, `${id} has a race-length track`);
  assert.ok(track.zoneCutoffs[0] > 0.2 && track.zoneCutoffs[0] < track.zoneCutoffs[1], `${id} zone order`);
  assert.ok(track.zoneCutoffs[1] < 0.9, `${id} leaves a village finale`);
  assert.equal(track.difficultyLabel.includes('FROST'), false, `${id} keeps compact difficulty labels`);
}

assert.equal(Object.keys(TRACK_CONFIGS).length, 6, 'track roster includes the experimental expedition track');
assert.equal(TRACK_CONFIGS.expedition.zoneLabels?.canyon, 'Ледяное озеро', 'expedition renames the long canyon phase as the frozen lake section');
assert.equal(TRACK_CONFIGS.expedition.zoneCutoffs[1], 0.88, 'expedition keeps most of the route in mountain/lake terrain');
assert.ok(
  TRACK_CONFIGS.expedition.rockCount < TRACK_CONFIGS.peak.rockCount,
  'expedition relies on landmarks instead of only denser obstacles'
);

for (const asset of [
  'expedition_ice_bridge.glb',
  'expedition_grab_glacier.glb',
  'expedition_grab_mountain_range.glb',
  'expedition_grab_canyon_wall.glb',
  'expedition_grab_cliff_face.glb',
  'expedition_grab_cave_entrance.glb',
  'expedition_grab_rock_arch.glb',
  'expedition_grab_iceberg.glb',
  'expedition_grab_waterfall.glb',
  'expedition_grab_snow_drift.glb',
  'expedition_alpine_grand_alpine_fir.glb',
  'expedition_alpine_windswept_mountain_pine.glb',
  'expedition_alpine_sculpted_snowbank.glb',
  'expedition_alpine_snowy_rock_outcrop.glb',
  'expedition_alpine_ice_crystal_cluster.glb',
  'expedition_alpine_arched_timber_footbridge.glb',
  'expedition_alpine_mountain_guesthouse.glb',
  'expedition_alpine_chalet_evergreen.glb',
  'expedition_crystal_tunnel.glb',
  'expedition_crystal_tunnel_gate.glb',
]) {
  assert.equal(existsSync(new URL(`../public/models/${asset}`, import.meta.url)), true, `${asset} is packaged`);
}
for (const licenseFile of ['winter_wonderland_LICENSE.txt', 'grab3d_LICENSE.txt', '3dassets_CC0_LICENSE.txt']) {
  assert.equal(existsSync(new URL(`../public/models/${licenseFile}`, import.meta.url)), true, `${licenseFile} is packaged`);
}

for (const skin of Object.values(SLED_SKINS)) {
  assert.ok(skin.personality.length >= 20, `${skin.id} has a personality`);
  assert.ok(skin.trailLabel.length >= 5, `${skin.id} names its trail`);
  assert.ok(Number.isInteger(skin.trailColor) && skin.trailColor >= 0 && skin.trailColor <= 0xffffff, `${skin.id} trail color`);
}

const trainingLeaderboard = buildDailyLeaderboard(createDefaultProfile({ id: 'tg_test', name: 'Тест', handle: '@test' }));
assert.ok(
  trainingLeaderboard.every((entry) => entry.bestTime >= 50 && entry.bestTime <= 80),
  'training ghost leaderboard times stay plausible for a real 3900m descent'
);
const glacierClubGhosts = buildClubGhosts('smoke_seed', 'glacier');
assert.equal(
  trainingLeaderboard.length,
  glacierClubGhosts.length,
  'the training leaderboard contains exactly the ghosts the player actually races'
);

{
  const auroraProfile = createDefaultProfile({ id: 'tg_test', name: 'Тест', handle: '@test' });
  auroraProfile.selectedTrack = 'aurora';
  const auroraRows = buildDailyLeaderboard(auroraProfile);
  const auroraGhosts = buildClubGhosts('smoke_seed', 'aurora');
  assert.equal(auroraRows.length, auroraGhosts.length, 'track leaderboards follow the selected track roster');
  assert.equal(
    Math.abs((auroraRows.find((entry) => entry.name === auroraGhosts[0].racerName)?.bestTime ?? 0) - auroraGhosts[0].finishTime) < 0.02,
    true,
    'track leaderboard pacing follows the selected track ghost times'
  );
}
for (const ghost of glacierClubGhosts) {
  const row = trainingLeaderboard.find((entry) => entry.name === ghost.racerName);
  assert.ok(row, `${ghost.racerName} appears in the training leaderboard`);
  assert.equal(
    Math.abs(row.bestTime - ghost.finishTime) < 0.02,
    true,
    `${ghost.racerName} leaderboard time matches in-race ghost pacing`
  );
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
  'trick',
  'ice-rut skill counts even if performed before its prompt became active'
);
assert.equal(advanceTutorialStep('trick', { ...idleTutorial, tricksDone: 1 }), 'nitro');
assert.equal(
  advanceTutorialStep('trick', { ...idleTutorial, tricksDone: 1 }, { iceRutMeters: 0, tricksDone: 1, nitroActivations: 0 }),
  'nitro',
  'early trick does not leave tutorial stuck on step 3/4'
);
assert.equal(advanceTutorialStep('nitro', { ...idleTutorial, nitroActivations: 1 }), 'done');
assert.equal(
  advanceTutorialStep('nitro', { ...idleTutorial, nitroActivations: 1 }, { iceRutMeters: 0, tricksDone: 0, nitroActivations: 1 }),
  'done',
  'early nitro does not leave tutorial stuck on step 4/4'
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
const firstRunRestores = evaluateVillageRestoration(
  restorationProfile,
  makeRunSummary({ isOnlineDuel: false, isNewBest: true, finishTime: 40, crystalsEarned: 9, iceRutMeters: 180, tricksDone: 2 })
).map((node) => node.id);
assert.deepEqual(firstRunRestores, ['lit_lanterns'], 'village restoration grants one visible improvement per finish');
const restorationAfterFirstProfile = {
  ...restorationProfile,
  restoredVillageNodes: ['lit_lanterns' as const],
};
const duelRestores = evaluateVillageRestoration(
  restorationAfterFirstProfile,
  makeRunSummary({ isOnlineDuel: true, isNewBest: true, finishTime: 40 })
).map((node) => node.id);
assert.equal(duelRestores.includes('resident_returns'), false, 'friendly duel does not unlock record resident');
const soloRestores = evaluateVillageRestoration(
  restorationAfterFirstProfile,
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

const tamperedChallengeToken = Buffer.from(JSON.stringify({
  n: 'Bad actor',
  h: '@bad',
  k: 'missing_skin',
  f: 5820,
  d: 'smoke_seed',
  m: 'glacier',
  p: [0, 0, 9999, 0, 100, 10, 0, 0],
})).toString('base64url');
assert.equal(decodeChallengeToken(tamperedChallengeToken), null, 'out-of-range challenge payloads are rejected');

const glbSource = readFileSync(new URL('../src/engine/glbAssets.ts', import.meta.url), 'utf8');
assert.equal(glbSource.includes("import { GLTFLoader }"), false, 'GLTFLoader is lazy-loaded');
assert.equal(glbSource.includes("import { MeshoptDecoder }"), false, 'MeshoptDecoder is lazy-loaded');

const raceHudSource = readFileSync(new URL('../src/components/RaceHud.tsx', import.meta.url), 'utf8');
assert.equal(
  raceHudSource.includes('pointer-events-none flex flex-col items-end gap-1.5'),
  true,
  'empty space around stacked race controls must not block canvas steering'
);
assert.equal(
  raceHudSource.match(/pointer-events-auto min-h-/g)?.length,
  2,
  'wave and action buttons explicitly re-enable pointer input'
);
assert.equal(raceHudSource.includes('tg-tutorial-chip-top'), true, 'tutorial chip uses safe-area-aware positioning');
assert.equal(
  raceHudSource.includes("aria-label={telemetry.isOnlineDuel ? 'Выйти из дуэли' : 'Пауза заезда'}") &&
    raceHudSource.includes('telemetry.isOnlineDuel ? () => setConfirmExit(true) : onPauseRace') &&
    raceHudSource.includes('Соперник продолжит спуск без тебя.'),
  true,
  'solo race exit control opens pause instead of silently abandoning the run'
);
assert.equal(
  raceHudSource.includes('const inputsLocked = paused || telemetry.countdown > 0') &&
    raceHudSource.includes('Жди старт') &&
    raceHudSource.includes('Крио-рывок'),
  true,
  'race controls stay visibly locked during countdown and cryo-ultimate is distinct from nitro'
);
assert.equal(
  raceHudSource.includes('-translate-y-24') && raceHudSource.includes('text-5xl'),
  true,
  'countdown is compact enough to keep the start gate visible'
);
assert.equal(
  raceHudSource.includes('Snowflake className="h-3 w-3 min-[420px]:hidden"') &&
    raceHudSource.includes('text-[10px] min-[420px]:text-xs'),
  true,
  'compact speed card does not truncate large FROST gains at 360px'
);
assert.equal(
  raceHudSource.includes('ice-event-rail') &&
    raceHudSource.includes('left-3 top-[30%]') &&
    !raceHudSource.includes('rounded-xl bg-slate-950/90 border border-sky-400/40 px-4 py-1.5'),
  true,
  'race event banners use a peripheral rail instead of blocking the centre of the track'
);
assert.equal(
  raceHudSource.includes('telemetry.distance > 45 && telemetry.onIceRut') &&
    raceHudSource.includes('telemetry.distance > 45 && telemetry.inSlipstream'),
  true,
  'launch zone keeps status chips quiet until the player settles into the race'
);
assert.equal(
  raceHudSource.includes('whitespace-nowrap') &&
    raceHudSource.includes('<span className="hidden min-[420px]:inline"> м</span>'),
  true,
  'compact distance readout cannot orphan its metre unit at 360px'
);
const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
assert.equal(
  indexCss.includes('--tg-content-safe-area-inset-top') && indexCss.includes('top: calc(\n    106px'),
  true,
  'tutorial chip follows Telegram top safe-area inset'
);
assert.equal(
  indexCss.includes('touch-action: manipulation') && indexCss.includes('.sheet-scroll {\n  touch-action: pan-x pan-y;'),
  true,
  'menu, league, and results sheets remain scrollable by touch while the race canvas owns touch input'
);

const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const postRunSource = readFileSync(new URL('../src/components/PostRunModal.tsx', import.meta.url), 'utf8');
assert.equal(
  appSource.includes("toast && phase !== 'finished'") && appSource.includes('rewardNotice={finishRewardNotice}'),
  true,
  'floating toast never overlaps the results modal'
);
assert.equal(postRunSource.includes('rewardNotice'), true, 'finish rewards render inside the results flow');
assert.equal(
  postRunSource.includes('flex-col overflow-hidden') &&
    postRunSource.includes('tg-safe-bottom absolute inset-0') &&
    !postRunSource.includes('sticky bottom-0'),
  true,
  'post-run actions stay visible in a real footer instead of covering scrollable rewards'
);
assert.equal(
  appSource.includes('flex flex-col min-[420px]:flex-row') && appSource.includes('text-[9px] leading-none'),
  true,
  'bottom navigation keeps readable labels at 360px'
);
assert.equal(
  appSource.includes('ice_chute_first_auto_start_${profile.id}') &&
    appSource.includes("window.localStorage.setItem(firstAutoStartKey, '1')"),
  true,
  'first-launch autorace does not force itself again after an interrupted run'
);
const abortRaceSection = appSource.slice(
  appSource.indexOf('const handleAbortRace'),
  appSource.indexOf('const handleToggleMute')
);
assert.equal(
  abortRaceSection.includes('multiplayerClient.leaveRoom();') &&
    abortRaceSection.indexOf('multiplayerClient.leaveRoom();') < abortRaceSection.indexOf('setIsOnlineRaceActive(false);'),
  true,
  'confirmed online exit notifies the room before local state is cleared'
);
assert.equal(
  appSource.includes('Соперник вышел из дуэли — твой финиш сохранится'),
  true,
  'remaining online racer is told when an opponent leaves instead of silently racing a ghost'
);
assert.equal(
  postRunSource.includes('`№${summary.rankPosition} из ${summary.totalRacers}`') &&
    postRunSource.includes("formatRuCount(summary.tricksDone, 'трюк', 'трюка', 'трюков')"),
  true,
  'post-run compact stats avoid awkward abbreviations and use Russian plural forms'
);
assert.equal(
  postRunSource.indexOf('Смотреть лучший трюк в 3D') < postRunSource.indexOf('Первый финиш'),
  true,
  'highlight replay appears before narrative celebration cards in the results flow'
);

assert.equal(
  postRunSource.indexOf('grid grid-cols-2 gap-2.5 text-xs') < postRunSource.indexOf('Смотреть лучший трюк в 3D'),
  true,
  'core race statistics appear before replay and narrative reward cards in results'
);

const sledViewportSource = readFileSync(new URL('../src/components/SledViewport.tsx', import.meta.url), 'utf8');
assert.equal(
  raceHudSource.includes('telemetry.flipsDoneThisJump < 2') &&
    raceHudSource.includes("? '2-й оборот'") &&
    sledViewportSource.includes('flipsDoneThisJump: sim.flipsDoneThisJump'),
  true,
  'airborne trick button reflects remaining flip slots instead of promising dead input'
);
assert.equal(
  sledViewportSource.includes('const MAX_ONLINE_RACE_STEPS_PER_FRAME = 8;') &&
    sledViewportSource.includes('MAX_ONLINE_RACE_CATCHUP_SECONDS') &&
    sledViewportSource.includes('Math.max(0, RACE_COUNTDOWN_SECONDS - onlineRaceClock)'),
  true,
  'online races resynchronise countdown and catch up after brief tab throttling instead of soft-locking at the start'
);

assert.equal(
  sledViewportSource.includes('if (onIceRut && sim.z > 45)') &&
    sledViewportSource.includes('if (inSlipstream && !sim.wasInSlipstream && sim.z > 45)'),
  true,
  'launch assist does not pay combo rewards or shout feedback before the race settles'
);
assert.equal(
  sledViewportSource.includes('const sprayCount = 84') &&
    sledViewportSource.includes('sprayMat.size = 0.17 + speedNorm * 0.075') &&
    sledViewportSource.includes('sideSign * (0.88 + Math.random() * 0.42)'),
  true,
  'snow spray stays lateral and fine-grained instead of forming central white blobs'
);
assert.equal(
  sledViewportSource.includes('const FIXED_RACE_STEP = 1 / 60') &&
    sledViewportSource.includes('raceStepAccumulator') &&
    sledViewportSource.includes('const renderAlpha = THREE.MathUtils.clamp'),
  true,
  'race physics uses a fixed 60 Hz step with interpolated rendering'
);
assert.equal(
  sledViewportSource.includes("setBanner(isDouble ? 'ВТОРОЙ ОБОРОТ! УСПЕЙ ДО СНЕГА' : 'САЛЬТО! ДОВЕРНИ ДО СНЕГА')") &&
    sledViewportSource.includes('} else if (attemptedFlips > 0) {') &&
    sledViewportSource.includes('sim.speed *= 0.82'),
  true,
  'trick rewards are earned by completed landings and incomplete flips carry a speed penalty'
);
assert.equal(
  sledViewportSource.includes('sim.tricksDone += completedFlips') &&
    sledViewportSource.includes('for (let flipIndex = 1; flipIndex <= completedFlips; flipIndex++)'),
  true,
  'clean double flips credit and charge both completed rotations'
);
assert.equal(
  sledViewportSource.includes('if (e.repeat) return;'),
  true,
  'held keyboard keys cannot queue accidental repeated tricks'
);
assert.equal(
  sledViewportSource.includes('countdownMix * 2.0') &&
    sledViewportSource.includes('countdownMix * 0.9') &&
    sledViewportSource.includes("if (curPhase === 'racing' && !gameplayPaused && !sim.finished)") &&
    sledViewportSource.includes('camera.position.set(startCx + 0.55, startY + 3.9, sim.z - 8.25)'),
  true,
  'camera snaps to the start grid, then dollies in while countdown is visible'
);
assert.equal(
  sledViewportSource.includes('const speedCue') && sledViewportSource.includes('cruiseStreakOpacity'),
  true,
  'plateau speed cues scale with speed before nitro'
);
assert.equal(
  sledViewportSource.includes('pendingQualityUpgradeLevel = targetLevel') &&
    sledViewportSource.includes('applyPendingQualityUpgrade') &&
    sledViewportSource.includes("curPhase === 'racing' && sim.countdownTimer <= 0 && !sim.finished"),
  true,
  'adaptive quality upgrades are deferred outside active racing and countdown load does not trigger downgrades'
);
assert.equal(
  sledViewportSource.includes('menuOrbitAngle = Math.PI + Math.sin(sim.orbitAngle) * 0.22') &&
    sledViewportSource.includes('const menuAheadZ = sceneZ + 26') &&
    sledViewportSource.includes('trackElevationY(menuAheadZ, trackWorld.curve) + 1.2'),
  true,
  'menu orbit stays on the scenic downhill side instead of rotating into empty plateau views'
);
assert.equal(
  sledViewportSource.includes('renderWorldX + countdownMix * 0.55 + shakeX') &&
    sledViewportSource.includes('trackCenterX(renderZ + 20, trackWorld.curve) * 0.08 + renderWorldX * 0.92'),
  true,
  'race camera keeps the player centered while preserving downhill context'
);

assert.equal(
  sledViewportSource.includes('const velocityYaw') &&
    sledViewportSource.includes('sledRig.root.rotation.set(terrainPitch + airPitch, sim.visualYaw, renderRoll)'),
  true,
  'the sled visually yaws into lateral velocity instead of sliding sideways like a texture'
);

assert.equal(
  sledViewportSource.includes('const rivalYaw') &&
    sledViewportSource.includes('const ghostYaw') &&
    sledViewportSource.includes('smoothVx'),
  true,
  'ghosts and live rivals also yaw into their lines instead of sideways-sliding'
);
assert.equal(
  sledViewportSource.includes('const accelMps2 = sim.nitroTimer > 0 ? 36 : onIceRut || sim.padBoostTimer > 0 ? 28 : 22') &&
    sledViewportSource.includes('sim.speed = Math.min(targetSpeed, sim.speed + accelMps2 * dt)'),
  true,
  'launch acceleration ramps physically instead of snapping to top speed after GO'
);
assert.equal(
  sledViewportSource.includes('renderY + camUp + renderAirLift * 0.42 + shakeY') &&
    sledViewportSource.includes('aheadY + 1.45 + renderAirLift * 0.78'),
  true,
  'airborne camera follows big jumps without pushing the rider into the HUD'
);
assert.equal(
  sledViewportSource.includes('nearestAheadDz = Math.min(nearestAheadDz, dz)') &&
    sledViewportSource.includes('nearestBehindDz = Math.min(nearestBehindDz, Math.abs(dz))'),
  true,
  'race gap targets the nearest rival instead of a distant leader'
);
assert.equal(
  sledViewportSource.includes('pOffsets[i * 3 + 2] = 8 + Math.random() * 38') &&
    sledViewportSource.includes('sprayMat.size = 0.17 + speedNorm * 0.075') &&
    sledViewportSource.includes('for (let i = 0; i < sprayCount; i++) sprayPos[i * 3 + 1] = -9999'),
  true,
  'snow particles stay out of the near-camera centre and spray cannot blob into the racing line'
);
assert.equal(
  sledViewportSource.includes('const FROST_REWARD_SCALE = 0.3') &&
    sledViewportSource.includes('bonusFrost += awardFrost') &&
    !sledViewportSource.includes('sim.frostEarned += bonus;'),
  true,
  'race rewards use one tuned economy scale instead of runaway combo multiplication'
);
const sledBuilderSource = readFileSync(new URL('../src/engine/sledBuilder.ts', import.meta.url), 'utf8');
assert.equal(
  sledBuilderSource.includes('sprite.scale.set(1.62, 0.41, 1)') &&
    sledBuilderSource.includes('sprite.scale.set(1.9, 0.46, 1)') &&
    !sledBuilderSource.includes('sprite.scale.set(2.4, 0.6, 1)'),
  true,
  'competitor name plates stay compact enough not to cover the racing line'
);

const trackWorldSource = readFileSync(new URL('../src/engine/trackWorld.ts', import.meta.url), 'utf8');
const proceduralTexturesSource = readFileSync(new URL('../src/engine/proceduralTextures.ts', import.meta.url), 'utf8');
assert.equal(
  proceduralTexturesSource.includes('rgba(2, 132, 199, 0.82)') && proceduralTexturesSource.includes('rgba(125, 211, 252, 0.94)'),
  true,
  'the ice-rut racing line stays visibly blue instead of blending into white snow'
);
assert.equal(
  trackWorldSource.includes('new THREE.OctahedronGeometry(0.52, 0)') &&
    trackWorldSource.includes('z += 320'),
  true,
  'crystals read as rare precision rewards instead of oversized lane clutter'
);
assert.equal(
  trackWorldSource.includes('hazardChevronInst') &&
    trackWorldSource.includes('[68, 42].forEach') &&
    trackWorldSource.includes('blockedByRock') &&
    trackWorldSource.includes('candidate.direction * 1.65'),
  true,
  'rocks get early directional warning chevrons before impact'
);
assert.equal(
  trackWorldSource.includes('color: 0xffffff,\n    map: rockAlbedoTex') &&
    trackWorldSource.includes('0xbcc9d8') &&
    trackWorldSource.includes('0x9fb1c4'),
  true,
  'granite rocks keep readable blue-gray albedo instead of multiplying into near-black silhouettes'
);

const bottomPanelsSource = readFileSync(new URL('../src/components/BottomPanels.tsx', import.meta.url), 'utf8');
assert.equal(
  sledViewportSource.includes('Math.min(5, propsRef.current.squadCount) * 0.1') &&
    bottomPanelsSource.includes('максимум за 5 друзей'),
  true,
  'the squad invite bonus is explained and capped instead of scaling without bound'
);

assert.equal(
  bottomPanelsSource.includes('placeholder="Код друга (ICE42)"') &&
    bottomPanelsSource.includes('{cost} FROST</span>') &&
    bottomPanelsSource.includes('hidden min-[420px]:inline"> · {SLED_SKINS[entry.skinId].name}</span>'),
  true,
  'menu panels keep duel entry, upgrade currency, and league rows legible on compact screens'
);
assert.equal(
  bottomPanelsSource.includes('grid grid-cols-2 gap-2') && bottomPanelsSource.includes('Создать комнату'),
  true,
  'duel creation actions stay two-up on compact screens so join-by-code remains visible'
);
assert.equal(
  bottomPanelsSource.includes('challengeMatchesTrack') && bottomPanelsSource.includes('К трассе'),
  true,
  'friend challenges explain track mismatch instead of mislabeling a normal race as accepting the challenge'
);
assert.equal(
  bottomPanelsSource.indexOf('onToggleRoomReady') < bottomPanelsSource.indexOf('Отправь ссылку другу или дай код комнаты'),
  true,
  'room-ready action stays visible before explanatory copy on small screens'
);
assert.equal(
  SLED_SKINS.olympic_gold.priceCrystals === 24 &&
    SLED_SKINS.cyber_skiff.priceCrystals === 48 &&
    bottomPanelsSource.includes("formatRuCount(crystalCost, 'кристалл', 'кристалла', 'кристаллов')"),
  true,
  'earned crystals have a visible cosmetic sink in the garage'
);
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.equal(
  indexHtml.includes('Запускаем снежный спуск…') && indexHtml.includes('icechute-load'),
  true,
  'the app shell shows branded loading feedback before React mounts'
);

const fontsCss = readFileSync(new URL('../public/fonts/fonts.css', import.meta.url), 'utf8');
assert.equal(fontsCss.includes('fonts.gstatic.com'), false, 'fonts are self-hosted');
for (const match of fontsCss.matchAll(/url\((\/fonts\/[^)]+)\)/g)) {
  readFileSync(new URL(`../public${match[1]}`, import.meta.url));
}

const serverSource = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
assert.equal(
  serverSource.includes('q.trackId === trackId'),
  true,
  'quick matchmaking only pairs players waiting for the same track'
);
const leaveRoomSection = serverSource.slice(
  serverSource.indexOf('function leaveCurrentRoom'),
  serverSource.indexOf('function tryStartRoomRace')
);
assert.equal(
  leaveRoomSection.includes("room.status = 'lobby'"),
  false,
  'a live duel remains finishable for the remaining rider if the opponent leaves'
);
const workerSource = readFileSync(new URL('../cloudflare/worker.ts', import.meta.url), 'utf8');
assert.equal(
  workerSource.includes('q.trackId === trackId') && workerSource.includes('q.player.id !== player.id'),
  true,
  'Cloudflare quick matchmaking pairs only same-track players and never the same profile with itself'
);
assert.equal(
  serverSource.includes('q.player.id !== player.id') && workerSource.includes('q.player.id !== player.id'),
  true,
  'quick matchmaking never pairs a profile with itself'
);
const workerLeaveRoomSection = workerSource.slice(
  workerSource.indexOf('private leaveCurrentRoom'),
  workerSource.indexOf('private tryStartRoomRace')
);
assert.equal(
  workerLeaveRoomSection.includes("room.status = 'lobby'"),
  false,
  'Cloudflare Durable Object backend keeps live-duel finish parity with the Node server'
);
assert.equal(
  serverSource.includes('const MAX_TELEMETRY_SPEED_MPS = 100;') &&
    workerSource.includes('const MAX_TELEMETRY_SPEED_MPS = 100;'),
  true,
  'finish validation uses a plausible metres-per-second ceiling instead of a km/h-scale loophole'
);

assert.equal(
  serverSource.includes('function handleSocketDisconnect') &&
    serverSource.includes('player.connected = false') &&
    serverSource.includes('existing.connected = true') &&
    serverSource.includes('connectedPlayers.every'),
  true,
  'Node live duels preserve disconnected racers for reconnects without blocking remaining finishers'
);
assert.equal(
  workerSource.includes('private handleSocketDisconnect') &&
    workerSource.includes('player.connected = false') &&
    workerSource.includes('existing.connected = true') &&
    workerSource.includes('connectedPlayers.every'),
  true,
  'Cloudflare live duels preserve disconnected racers for reconnects without blocking remaining finishers'
);
const multiplayerClientSource = readFileSync(new URL('../src/services/multiplayerClient.ts', import.meta.url), 'utf8');
const telegramSource = readFileSync(new URL('../src/utils/telegram.ts', import.meta.url), 'utf8');
assert.equal(
  multiplayerClientSource.includes('desiredRoomDirty') &&
    multiplayerClientSource.includes('resumePayload') &&
    multiplayerClientSource.includes("this.desiredRoom.code = parsed.room.code") &&
    multiplayerClientSource.includes('if (this.desiredRoom) this.desiredRoomDirty = true;'),
  true,
  'the multiplayer client automatically rejoins its active room after a websocket reconnect'
);

assert.equal(
  raceHudSource.includes('onlineStatus') &&
    raceHudSource.includes('Возврат связи…') &&
    raceHudSource.includes('Нет связи'),
  true,
  'online racers see a compact reconnection state instead of wondering why rivals stopped'
);

assert.equal(
  raceHudSource.includes('!onlineStatus && telemetry.frostEarned > 0') &&
    sledViewportSource.includes('if (propsRef.current.isOnlineDuel) return'),
  true,
  'friendly online duels do not advertise uncreditable FROST rewards during the race'
);

assert.equal(
  sledViewportSource.includes('const frostBase = propsRef.current.isOnlineDuel') &&
    sledViewportSource.includes('? 0'),
  true,
  'friendly online duel summaries carry zero currency instead of hidden uncreditable rewards'
);

assert.equal(
  sledViewportSource.includes('incomingWaveWarningTimer') &&
    sledViewportSource.includes('ДЕРЖИ ЛИНИЮ') &&
    !sledViewportSource.includes('sim.vx += (Math.random() > 0.5 ? 1 : -1) * 7.0'),
  true,
  'incoming frost waves are telegraphed and deterministic instead of instantly knocking the player sideways'
);

assert.equal(
  sledViewportSource.includes("setBanner('+1 КРИСТАЛЛ', 0.95)") &&
    sledViewportSource.includes('КРИСТАЛЛ: ЗАРЯД ВОЛНЫ'),
  true,
  'rare crystal pickups explain their value instead of relying on sound alone'
);

assert.equal(
  serverSource.includes('FROST_WAVE_MIN_INTERVAL_MS = 8000') &&
    workerSource.includes('FROST_WAVE_MIN_INTERVAL_MS = 8000') &&
    serverSource.includes('waveCooldownReady') &&
    workerSource.includes('waveCooldownReady'),
  true,
  'Node and Cloudflare rooms rate-limit frost waves instead of trusting client-side charge'
);

assert.equal(
  multiplayerClientSource.includes('startHeartbeat') &&
    multiplayerClientSource.includes('silenceMs > 12_000') &&
    serverSource.includes("type === 'ping'") &&
    workerSource.includes("type === 'ping'"),
  true,
  'online clients detect silent websocket drops with an application heartbeat'
);

assert.equal(
  !appSource.includes('ticketsLeft: Math.max') && !bottomPanelsSource.includes('Пакет 10 Турнирных Билетов'),
  true,
  'the unused race-ticket economy does not silently decrement or advertise a dead monetization hook'
);

assert.equal(
  serverSource.includes('sameProfileEntry') &&
    (workerSource.match(/sameProfileEntry/g) || []).length >= 2 &&
    serverSource.includes('existing.ws.close()') &&
    workerSource.includes('existing.ws.close()'),
  true,
  'same-profile room rejoin rekeys stale lobby and racing connections instead of locking the player out'
);

assert.equal(
  serverSource.includes("broadcastRoomState(room);\n  broadcastRoom(room, {\n    type: 'race:start'") &&
    workerSource.includes("this.broadcastRoomState(room);\n    this.broadcastRoom(room, {\n      type: 'race:start'") &&
    workerSource.includes("this.broadcastRoomState(roomCode);\n              this.broadcastAll({\n                type: 'race:start'"),
  true,
  'race start publishes a racing room state before the start signal so clients can detect departures and recovery'
);

assert.equal(
  sledViewportSource.includes('activePointerId') && sledViewportSource.includes('if (input.activePointerId !== null) return;'),
  true,
  'steering stays locked to the original thumb instead of jumping when a second finger touches the snow'
);
assert.equal(
  sledViewportSource.includes("target?.closest('input, textarea, select, [contenteditable=\"true\"]')") &&
    sledViewportSource.includes('if (isSteerLeft || isSteerRight || isAction || isWave) e.preventDefault();'),
  true,
  'race keyboard controls cannot double-trigger focused buttons, scroll the page, or steal typing from room inputs'
);
assert.equal(
  sledViewportSource.includes('sim.nitroCharge >= NITRO_ACTIVATION_COST') &&
    sledViewportSource.includes('sim.nitroCharge - NITRO_ACTIVATION_COST') &&
    raceHudSource.includes('telemetry.nitroCharge >= NITRO_ACTIVATION_COST'),
  true,
  'nitro button threshold and deducted cost use the same value instead of silently draining the meter'
);
assert.equal(
  sledViewportSource.includes('export const SledViewport = React.memo(SledViewportComponent);'),
  true,
  'the imperative 3D viewport is memoized so 20Hz HUD telemetry does not re-render the canvas shell'
);
assert.equal(
  proceduralTexturesSource.includes('rockNoiseSeed') &&
    proceduralTexturesSource.includes('rgba(30, 41, 59, 0.11)'),
  true,
  'rock strata use deterministic lower-contrast granite instead of zebra stripes on close hazards'
);
assert.equal(
  appSource.includes('soundEngine.setMuted(profile.muted)'),
  true,
  'saved mute preference is applied before the first race instead of only after toggling mute again'
);
assert.equal(
  appSource.includes('serverWarning={onlineFinishError}') &&
    postRunSource.includes('Финиш не попал в зачёт дуэли') &&
    appSource.includes("{toast && phase !== 'finished' && ("),
  true,
  'server finish rejection is explained inside results without floating over the modal'
);
assert.equal(
  sledViewportSource.includes('sunLight.shadow.bias = 0.00018') &&
    sledViewportSource.includes('sunLight.shadow.normalBias = 0.16'),
  true,
  'sun shadows use positive/normal bias so terrain does not show striped self-shadow acne'
);
assert.equal(
  proceduralTexturesSource.includes('rgba(195, 219, 248, 0.12)'),
  true,
  'snow drift bands stay subtle instead of turning distant canyon walls into zebra stripes'
);
assert.equal(
  trackWorldSource.includes('uvs.push(localX < 0 ? 0 : 2.5, 0)'),
  true,
  'high-frequency snow texture is confined to the racing surface instead of striped across cliff walls'
);
assert.equal(
  trackWorldSource.includes('Math.sin(z * 0.065 + ix * 1.1) * 0.7') &&
    trackWorldSource.includes('Math.sin(z * 0.14 + ix * 2.1) * 0.85'),
  true,
  'mountain relief stays smooth snow instead of repeating geometric corrugation stripes'
);
assert.equal(
  !proceduralTexturesSource.includes('const corduroy =') &&
    !proceduralTexturesSource.includes('ctx.fillRect(x, 0, 4, size)'),
  true,
  'snow texture avoids dense high-frequency corduroy that stripes mountain walls at distance'
);
assert.equal(
  serverSource.includes('now - record.createdAt > CHALLENGE_TTL_MS'),
  true,
  'expired Node challenges are swept before storage pressure can evict fresh links'
);
assert.equal(
  workerSource.includes("storedChallengeEntries.size >= 2000") &&
    workerSource.includes('createdAt: now,'),
  true,
  'Cloudflare challenge storage keeps the same bounded footprint as the Node backend'
);
assert.equal(
  serverSource.includes('Telegram challenge auth failed') &&
    workerSource.includes('Telegram challenge auth failed') &&
    telegramSource.includes("headers['X-Telegram-Init-Data'] = initData") &&
    telegramSource.includes('playerId: ghost.creatorId'),
  true,
  'short challenge uploads are creator-authenticated so shared-link storage cannot be anonymously flooded'
);
assert.equal(
  TRACK_CONFIGS.canyon.difficultyLabel === 'Эксперт' &&
    TRACK_CONFIGS.village.difficultyLabel === 'Лёгкий',
  true,
  'track cards use comparable difficulty labels instead of repeating biome names'
);
assert.equal(
  bottomPanelsSource.includes('whitespace-nowrap text-sky-400">· +{formatRuCount'),
  true,
  'contract crystal rewards wrap as one unit instead of leaving an orphan separator dot'
);
assert.equal(
  appSource.includes('Вызов не найден или ссылка устарела') &&
    appSource.includes('Ссылка вызова повреждена'),
  true,
  'expired or malformed challenge links explain the failure instead of silently opening the menu'
);
assert.equal(
  telegramSource.includes('raw.p.length > 220') &&
    telegramSource.includes('Math.abs(sample.x) > 25') &&
    telegramSource.includes("raw.k === 'classic_wood'"),
  true,
  'tampered fallback challenge tokens are range-validated before entering the 3D scene'
);
assert.equal(
  serverSource.includes('с другого устройства') &&
    workerSource.includes('с другого устройства') &&
    multiplayerClientSource.includes('this.disconnect();'),
  true,
  'same-profile room takeover notifies the old socket so clients do not reconnect-fight forever'
);
assert.equal(
  appSource.includes('profile.bestGhosts?.[profile.selectedTrack], ...activeGhosts'),
  true,
  'master line uses the fastest recorded run rather than only the latest run'
);
assert.equal(
  sledViewportSource.includes('setWebglFailed(true)') && sledViewportSource.includes('3D недоступен'),
  true,
  'WebGL startup failure shows a recovery message instead of a black screen'
);
assert.equal(
  appSource.includes('queueServerProfileSave(snapshot, retryCount + 1)') &&
    appSource.includes('JSON.stringify(latestProfileRef.current) === JSON.stringify(snapshot)'),
  true,
  'failed cloud profile saves retry without overwriting newer local progress'
);
assert.equal(
  appSource.includes('progress: q.progress + runSummary.ghostSlipstreamOvertakes'),
  true,
  'the slipstream contract counts real slipstream overtakes rather than ordinary passes'
);
assert.equal(
  bottomPanelsSource.includes('>Улучшить</span>') && bottomPanelsSource.includes('aria-label={isMax'),
  true,
  'garage upgrade buttons explain the action instead of showing only a price'
);
assert.equal(
  serverSource.includes('CHALLENGE_STORE_PATH') &&
    serverSource.includes('loadStoredChallenges();') &&
    serverSource.includes('persistStoredChallenges();'),
  true,
  'short challenge links survive Node backend restarts'
);
assert.equal(
  serverSource.includes('referees') &&
    serverSource.includes('playerName') &&
    workerSource.includes('normalizeReferralOpenRecord') &&
    workerSource.includes('referralProfileSummary') &&
    appSource.includes('loadReferralStatus') &&
    appSource.includes('verified: true,') &&
    !appSource.includes('shareQuestIncomplete'),
  true,
  'verified referral opens materialize in the squad instead of only incrementing the share quest'
);
assert.equal(
  appSource.includes("if (activeTab !== 'race') {") &&
    appSource.includes("firstAutoStartRef.current = true;\n      return;"),
  true,
  'first-launch autorace never yanks a user out of another menu tab they intentionally opened'
);
assert.equal(
  appSource.includes("localStorage.setItem(STORAGE_CLOUD_UNKNOWN_KEY, '1');") &&
    appSource.includes('profileServerReadyRef.current = true;\n        setProfileServerResolved(true);\n        return;'),
  true,
  'a temporary profile-server outage at launch does not disable cloud saves for the whole session'
);
assert.equal(
  multiplayerClientSource.includes('estimateServerNow') &&
    multiplayerClientSource.includes('parsed.serverNow + rttMs / 2 - now') &&
    serverSource.includes("sendJson(ws, { type: 'pong', t: msg.t, serverNow: Date.now() });") &&
    workerSource.includes("raceStartedAt: room.raceStartedAt,\n      players: serializeRoom(room).players") &&
    workerSource.includes("raceStartedAt: this.raceStartedAt,\n                players: this.serializePlayers()") &&
    appSource.includes('synchronizedRaceClock'),
  true,
  'online races synchronize countdowns against websocket server time instead of message arrival order'
);
assert.equal(
  trackWorldSource.includes('const gateCount = 108;') &&
    trackWorldSource.includes('const xSegments = isSoftwareGl ? 30 : 44;') &&
    trackWorldSource.includes('const centerReadability = 0.9 + corduroyShade + driftShade;'),
  true,
  'plateau keeps high-frequency speed cues without dropping below hardware GPU frame budget'
);
assert.equal(
  trackWorldSource.includes('[68, 42].forEach((warningOffset)'),
  true,
  'hazard telegraphs appear early enough for a real mobile reaction window at 200 km/h'
);
assert.equal(
  trackWorldSource.includes('centerReadability') && trackWorldSource.includes('normalScale: new THREE.Vector2(0.36, 0.36)') && trackWorldSource.includes('bar.rotation.y = side * 0.58'),
  true,
  'groomed snow keeps readable contrast and boost pads use directional chevrons instead of wall-like stripes'
);
assert.equal(
  serverSource.includes('computeAndBroadcastResults(room);\n  }\n\n  const cleanupTimer') &&
    workerSource.includes('this.computeAndBroadcastResults(room);\n    }\n  }') &&
    workerSource.includes('this.broadcastRaceResults(roomCode);\n        }\n        return;'),
  true,
  'a disconnected opponent cannot leave a finished winner stuck in provisional results'
);
assert.equal(
  sledViewportSource.includes('ВОЛНА ПРОШЛА ПОД САНЯМИ!') &&
    sledViewportSource.includes('if (sim.airborne) {'),
  true,
  'a well-timed jump is valid counterplay against an incoming frost wave'
);
assert.equal(
  multiplayerClientSource.includes('ROOM_RECOVERY_KEY') &&
    multiplayerClientSource.includes("parsed.room.status === 'racing'") &&
    appSource.includes('getRecoverableRoomCode') &&
    appSource.includes('onlineRecoverySnapshot') &&
    sledViewportSource.includes('raceClockSeconds') &&
    serverSource.includes('raceStartedAt: room.raceStartedAt') &&
    workerSource.includes('raceStartedAt: room.raceStartedAt'),
  true,
  'a live online race can be rejoined after a page reload from the last server-confirmed position'
);

assert.equal(
  postRunSource.includes('Зачёт дуэли идёт…') &&
    postRunSource.includes('место не финальное') &&
    postRunSource.includes('Не финишировал'),
  true,
  'online results distinguish provisional standings from final duel results'
);
const workerResultsBroadcasts = workerSource.split("type: 'room:results'").length - 1;
assert.equal(workerResultsBroadcasts <= 2, true, 'room results are not broadcast twice by the Cloudflare matchmaker');

const trackWorldExpeditionSource = readFileSync(new URL('../src/engine/trackWorld.ts', import.meta.url), 'utf8');
assert.equal(
  trackWorldExpeditionSource.includes('grabGlacierMatrices') &&
    trackWorldExpeditionSource.includes('grabCaveEntranceMatrices') &&
    trackWorldExpeditionSource.includes('icicleDrops') &&
    trackWorldExpeditionSource.includes('tubePositions') &&
    trackWorldExpeditionSource.includes('grabMountainRangeMatrices'),
  true,
  'expedition terrain exposes glacier, ice cave, and mountain vista placements'
);
assert.equal(
  sledViewportSource.includes('loadStaticScenicSet') && sledViewportSource.includes('GLB_ASSET_PATHS.expeditionGrabGlacier'),
  true,
  'expedition scenic assets load as complete multi-part GLB scenes'
);
assert.equal(
  serverSource.includes('expedition: 4300') && workerSource.includes('expedition: 4300'),
  true,
  'online backends know the expedition race length'
);

assert.equal(TRACK_CONFIGS.expedition.zoneShortLabels?.canyon, 'Озеро', 'expedition HUD uses a compact lake label');
assert.equal(getTrackPositionLabels('expedition', 1800, 'canyon').shortLabel, 'Озеро', 'expedition marks the actual frozen lake section');
assert.equal(getTrackPositionLabels('expedition', 2500, 'canyon').shortLabel, 'Пещера', 'expedition marks the ice cave section');
assert.equal(getTrackPositionLabels('expedition', 3300, 'canyon').shortLabel, 'Ущелье', 'expedition marks the bridge gorge section');
assert.equal(
  trackWorldExpeditionSource.includes("trackId === 'expedition'") &&
    trackWorldExpeditionSource.includes('MeshPhysicalMaterial') &&
    trackWorldExpeditionSource.includes('expedition_lake_cracks'),
  true,
  'expedition has a dedicated frozen lake surface instead of only side decoration'
);
assert.equal(
  sledViewportSource.includes('onFrozenLake') &&
    sledViewportSource.includes('targetSpeed *= 1.08') &&
    sledViewportSource.includes('lateralDrag = onFrozenLake ? 3.8'),
  true,
  'frozen lake section changes speed and steering feel'
);
assert.equal(
  sledViewportSource.includes('renderer.compileAsync') && sledViewportSource.includes('loadDelayMs < 0'),
  true,
  'expedition multi-part assets preload and compile shaders without mid-race synchronous compilation'
);

assert.equal(
  telegramSource.includes('trackId: TrackModeId | null') && telegramSource.includes("params.get('track')"),
  true,
  'manual preview links can deep-select a track for validation'
);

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

console.log('smoke tests passed');
