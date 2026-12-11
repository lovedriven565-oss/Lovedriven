export type SledSkinId = 'classic_wood' | 'arctic_carbon' | 'olympic_gold' | 'cyber_skiff';
export type TrackModeId = 'glacier' | 'aurora' | 'peak' | 'canyon' | 'village' | 'expedition';
export type ZonePhase = 'plateau' | 'canyon' | 'village';
export type MasteryChallengeId = 'canyon_clean' | 'near_miss_streak' | 'perfect_landing';

export interface ZoneAtmosphere {
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  headlightIntensity: number;
  exposure: number;
}

export interface TrackConfig {
  id: TrackModeId;
  name: string;
  subtitle: string;
  length: number;
  slope: number;
  rockCount: number;
  rampSpacing: number;
  frostMultiplier: number;
  difficultyLabel: string;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  snowCenterColor: number;
  snowBankColor: number;
  snowRidgeColor: number;
  skyMode: 0 | 1 | 2 | 3 | 4;
  zoneCutoffs: [number, number];
  zones: Record<ZonePhase, ZoneAtmosphere>;
  zoneLabels?: Record<ZonePhase, string>;
  zoneShortLabels?: Record<ZonePhase, string>;
}

export interface SledSkin {
  id: SledSkinId;
  name: string;
  subtitle: string;
  priceFrost: number;
  priceCrystals?: number;
  priceStars?: number;
  hullColor: number;
  accentColor: number;
  runnerColor: number;
  parkaColor: number;
  scarfColor: number;
  hullRoughness: number;
  hullMetalness: number;
  bonusLabel: string;
  speedBonus: number;
  personality: string;
  trailColor: number;
  trailLabel: string;
}

export interface UpgradeLevels {
  runners: number;
  edges: number;
  booster: number;
}

export interface GhostSample {
  t: number;
  z: number;
  x: number;
  roll: number;
}

export interface GhostRun {
  id: string;
  racerName: string;
  handle: string;
  skinId: SledSkinId;
  finishTime: number;
  seed: string;
  trackId?: TrackModeId;
  isChallengedFriend?: boolean;
  isSyntheticClub?: boolean;
  isCompacted?: boolean;
  creatorId?: string;
  samples: GhostSample[];
}

export interface QuestItem {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardFrost: number;
  rewardCrystals: number;
  claimed: boolean;
  type: 'ice_meters' | 'tricks' | 'overtakes' | 'races' | 'share';
}

export interface SquadMember {
  id: string;
  name: string;
  handle: string;
  bestTime: number | null;
  earnedForYou: number;
  joinedToday: boolean;
  verified?: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  handle: string;
  bestTime: number;
  skinId: SledSkinId;
  isPlayer?: boolean;
  isFriend?: boolean;
  prizeHint?: string;
}

export interface LiveTelemetry {
  speedKmh: number;
  distance: number;
  totalDistance: number;
  elapsedTime: number;
  nitroCharge: number;
  nitroActive: boolean;
  nitroActivations: number;
  iceRutMeters: number;
  onIceRut: boolean;
  inSlipstream: boolean;
  slipstreamTargetName: string | null;
  airborne: boolean;
  flipsDoneThisJump: number;
  tricksDone: number;
  overtakes: number;
  frostEarned: number;
  crystalsEarned: number;
  comboCount: number;
  feverMode: boolean;
  waveCharge: number;
  isOnlineDuel: boolean;
  incomingWaveFlash: number;
  countdown: number;
  bannerEvent: string | null;
  foxLine: string | null;
  rankPosition: number;
  totalRacers: number;
  gapMeters: number; // positive = ahead of 1st rival/ghost, negative = behind
  playerX: number;
  zonePhase: ZonePhase;
  zoneLabel: string;
  zoneShortLabel: string;
}

export interface ReplayFrame {
  t: number;
  z: number;
  x: number;
  y: number;
  roll: number;
  flip: number;
  speed: number;
  nitro: boolean;
}

export interface RunHighlight {
  label: string;
  startTime: number;
  endTime: number;
  frames: ReplayFrame[];
}

export interface RunSummary {
  trackId: TrackModeId;
  finishTime: number;
  isNewBest: boolean;
  previousBest: number | null;
  rankPosition: number;
  totalRacers: number;
  frostBase: number;
  frostSquadBonus: number;
  frostTotal: number;
  crystalsEarned: number;
  iceRutMeters: number;
  tricksDone: number;
  overtakes: number;
  ghostSlipstreamOvertakes: number;
  crashCount: number;
  nearMissCount: number;
  canyonTouches: number;
  bestNearMissStreak: number;
  perfectLandings: number;
  maxSpeedKmh: number;
  peakCombo: number;
  beatFriendName: string | null;
  isOnlineDuel?: boolean;
  recordedGhost: GhostRun;
  highlight?: RunHighlight;
  foxFinishLine?: string | null;
}

export type VillageNodeId =
  | 'lit_lanterns'
  | 'cocoa_stall'
  | 'bridge_repair'
  | 'tree_decor'
  | 'resident_returns'
  | 'tower_bell'
  | 'firewood_stack'
  | 'market_awning'
  | 'star_garland'
  | 'bench_circle'
  | 'rink_lights'
  | 'village_square';

export type DailyGoalType = 'crystals' | 'ice_rut' | 'tricks' | 'overtakes';

export interface DailyGoalState {
  date: string;
  progress: number;
  completed: boolean;
}

export interface DailyGiftState {
  lastClaimDate: string;
  streak: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  handle: string;
  frostBalance: number;
  crystalsBalance: number;
  starsPassActive: boolean;
  schemaVersion: number;
  bestTime: number | null;
  bestTimes: Record<TrackModeId, number | null>;
  verifiedBestTime: number | null;
  verifiedBestTimes: Record<TrackModeId, number | null>;
  raceHistory: Record<TrackModeId, number[]>;
  masteryBadges: Record<TrackModeId, MasteryChallengeId[]>;
  selectedTrack: TrackModeId;
  bestGhosts: Partial<Record<TrackModeId, GhostRun>>;
  masterGhosts: Partial<Record<TrackModeId, GhostRun>>;
  totalRuns: number;
  masterLineEnabled: boolean;
  selectedSkin: SledSkinId;
  unlockedSkins: SledSkinId[];
  upgrades: UpgradeLevels;
  quests: QuestItem[];
  squad: SquadMember[];
  muted: boolean;
  restoredVillageNodes: VillageNodeId[];
  dailyGoal: DailyGoalState;
  dailyGift: DailyGiftState;
}

export type GamePhase = 'menu' | 'racing' | 'finished';
export type ActiveTab = 'race' | 'duel' | 'garage' | 'league' | 'squad';

