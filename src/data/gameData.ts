import {
  DailyGiftState,
  DailyGoalState,
  DailyGoalType,
  GhostRun,
  GhostSample,
  LeaderboardEntry,
  MasteryChallengeId,
  PlayerProfile,
  QuestItem,
  RunSummary,
  SledSkin,
  SledSkinId,
  TrackConfig,
  TrackModeId,
  VillageNodeId,
  ZonePhase,
} from '../types/game';

export const PROFILE_SCHEMA_VERSION = 3;
export const TRACK_LENGTH = 2600;
export const NITRO_ACTIVATION_COST = 35;
export const TRACK_HALF_WIDTH = 14.5;

export const ZONE_LABELS: Record<ZonePhase, string> = {
  plateau: 'Высокогорное плато',
  canyon: 'Ледяной каньон',
  village: 'Альпийская деревня',
};

export function getZoneLabel(trackId: TrackModeId, phase: ZonePhase): string {
  return TRACK_CONFIGS[trackId].zoneLabels?.[phase] ?? ZONE_LABELS[phase];
}

export function getZoneShortLabel(trackId: TrackModeId, phase: ZonePhase): string {
  return (
    TRACK_CONFIGS[trackId].zoneShortLabels?.[phase] ??
    (phase === 'canyon' ? 'Каньон' : phase === 'village' ? 'Деревня' : 'Плато')
  );
}

export function getTrackPositionLabels(
  trackId: TrackModeId,
  z: number,
  phase: ZonePhase
): { label: string; shortLabel: string } {
  if (trackId === 'expedition' && phase === 'canyon') {
    if (z < 1510) return { label: 'Скальный коридор', shortLabel: 'Коридор' };
    if (z < 2145) return { label: 'Ледяное озеро', shortLabel: 'Озеро' };
    if (z < 2620) return { label: 'Ледяная пещера', shortLabel: 'Пещера' };
    if (z < 3400) return { label: 'Ущелье моста', shortLabel: 'Ущелье' };
    return { label: 'Хрустальный подъём', shortLabel: 'Подъём' };
  }
  return { label: getZoneLabel(trackId, phase), shortLabel: getZoneShortLabel(trackId, phase) };
}

export const MASTERY_CHALLENGES: Array<{
  id: MasteryChallengeId;
  title: string;
  shortTitle: string;
  description: string;
}> = [
  {
    id: 'canyon_clean',
    title: 'Каньон без касаний',
    shortTitle: 'Каньон чисто',
    description: 'Не задень валуны и ледяные глыбы в каньоне',
  },
  {
    id: 'near_miss_streak',
    title: 'Три впритирку подряд',
    shortTitle: '3 впритирку',
    description: 'Собери серию из 3 опасных объездов без удара',
  },
  {
    id: 'perfect_landing',
    title: 'Идеальное приземление',
    shortTitle: 'Приземление',
    description: 'Приземли хотя бы один трюк чисто и с разгоном',
  },
];

export function evaluateMasteryChallenges(
  summary: Pick<RunSummary, 'canyonTouches' | 'bestNearMissStreak' | 'perfectLandings'>
): MasteryChallengeId[] {
  const completed: MasteryChallengeId[] = [];
  if (summary.canyonTouches === 0) completed.push('canyon_clean');
  if (summary.bestNearMissStreak >= 3) completed.push('near_miss_streak');
  if (summary.perfectLandings > 0) completed.push('perfect_landing');
  return completed;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function computeZoneProgress(
  z: number,
  trackLength: number,
  cutoffs: [number, number]
): {
  phase: ZonePhase;
  plateauWeight: number;
  canyonWeight: number;
  villageWeight: number;
} {
  const frac = Math.max(0, Math.min(1, z / Math.max(1, trackLength)));
  const [c1, c2] = cutoffs;
  const blend = 0.085;

  const canyonEnter = smoothstep(c1 - blend, c1 + blend, frac);
  const villageEnter = smoothstep(c2 - blend, c2 + blend, frac);

  const plateauWeight = Math.max(0, 1 - canyonEnter);
  const canyonWeight = Math.max(0, canyonEnter * (1 - villageEnter));
  const villageWeight = Math.max(0, villageEnter);

  const phase: ZonePhase =
    frac >= c2 ? 'village' : frac >= c1 ? 'canyon' : 'plateau';

  return { phase, plateauWeight, canyonWeight, villageWeight };
}

export const TRACK_CONFIGS: Record<TrackModeId, TrackConfig> = {
  glacier: {
    id: 'glacier',
    name: 'Золотой ледник',
    subtitle: 'Дневной спуск: плато · ледяной каньон · деревня',
    length: 3900,
    slope: 0.23,
    rockCount: 78,
    rampSpacing: 330,
    frostMultiplier: 1.0,
    difficultyLabel: 'Стандарт',
    fogColor: 0xd6e6fa,
    fogDensity: 0.0044,
    sunColor: 0xffe8c2,
    sunIntensity: 2.55,
    hemiSky: 0xdbeafe,
    hemiGround: 0x334155,
    snowCenterColor: 0xf4f8ff,
    snowBankColor: 0xc5dcf8,
    snowRidgeColor: 0x475c7a,
    skyMode: 0,
    zoneCutoffs: [0.34, 0.68],
    zones: {
      plateau: {
        fogColor: 0xd6e6fa,
        fogDensity: 0.0042,
        sunColor: 0xffe8c2,
        sunIntensity: 2.55,
        hemiSky: 0xdbeafe,
        hemiGround: 0x334155,
        hemiIntensity: 0.92,
        rimColor: 0x7dd3fc,
        headlightIntensity: 0,
        exposure: 1.08,
      },
      canyon: {
        fogColor: 0x102d46,
        fogDensity: 0.0068,
        sunColor: 0x99f6e4,
        sunIntensity: 1.55,
        hemiSky: 0x67e8f9,
        hemiGround: 0x0f1f33,
        hemiIntensity: 0.78,
        rimColor: 0x22d3ee,
        headlightIntensity: 44,
        exposure: 1.15,
      },
      village: {
        fogColor: 0x26324d,
        fogDensity: 0.0048,
        sunColor: 0xffb86c,
        sunIntensity: 1.85,
        hemiSky: 0x93c5fd,
        hemiGround: 0x422a1d,
        hemiIntensity: 0.86,
        rimColor: 0xfbbf24,
        headlightIntensity: 22,
        exposure: 1.14,
      },
    },
  },
  aurora: {
    id: 'aurora',
    name: 'Северное сияние',
    subtitle: 'Ночной спуск под авророй с фарой и кристаллами',
    length: 4050,
    slope: 0.25,
    rockCount: 96,
    rampSpacing: 300,
    frostMultiplier: 1.35,
    difficultyLabel: 'Хард',
    fogColor: 0x0b1730,
    fogDensity: 0.0052,
    sunColor: 0x99f6e4,
    sunIntensity: 1.55,
    hemiSky: 0x2dd4bf,
    hemiGround: 0x0f172a,
    snowCenterColor: 0xcbe4ff,
    snowBankColor: 0x6086b8,
    snowRidgeColor: 0x1e293b,
    skyMode: 1,
    zoneCutoffs: [0.34, 0.68],
    zones: {
      plateau: {
        fogColor: 0x0b1730,
        fogDensity: 0.005,
        sunColor: 0x99f6e4,
        sunIntensity: 1.55,
        hemiSky: 0x2dd4bf,
        hemiGround: 0x0f172a,
        hemiIntensity: 0.68,
        rimColor: 0x2dd4bf,
        headlightIntensity: 62,
        exposure: 1.24,
      },
      canyon: {
        fogColor: 0x071a2d,
        fogDensity: 0.0072,
        sunColor: 0x5eead4,
        sunIntensity: 1.25,
        hemiSky: 0x38bdf8,
        hemiGround: 0x091322,
        hemiIntensity: 0.64,
        rimColor: 0x38bdf8,
        headlightIntensity: 78,
        exposure: 1.28,
      },
      village: {
        fogColor: 0x161f38,
        fogDensity: 0.0049,
        sunColor: 0xfdba74,
        sunIntensity: 1.5,
        hemiSky: 0x60a5fa,
        hemiGround: 0x3b2416,
        hemiIntensity: 0.74,
        rimColor: 0xfbbf24,
        headlightIntensity: 48,
        exposure: 1.24,
      },
    },
  },
  peak: {
    id: 'peak',
    name: 'Адреналин-Пик',
    subtitle: 'Крутой склон, закатные скалы и бешенный темп',
    length: 4200,
    slope: 0.28,
    rockCount: 105,
    rampSpacing: 255,
    frostMultiplier: 1.65,
    difficultyLabel: 'Экстрим',
    fogColor: 0xeadcf2,
    fogDensity: 0.0046,
    sunColor: 0xfdba74,
    sunIntensity: 2.75,
    hemiSky: 0xfde68a,
    hemiGround: 0x3b2f4a,
    snowCenterColor: 0xfff5f5,
    snowBankColor: 0xd8c3e8,
    snowRidgeColor: 0x4c3a5c,
    skyMode: 2,
    zoneCutoffs: [0.35, 0.7],
    zones: {
      plateau: {
        fogColor: 0xeadcf2,
        fogDensity: 0.0045,
        sunColor: 0xfdba74,
        sunIntensity: 2.35,
        hemiSky: 0xfde68a,
        hemiGround: 0x3b2f4a,
        hemiIntensity: 0.82,
        rimColor: 0xf472b6,
        headlightIntensity: 0,
        exposure: 1.02,
      },
      canyon: {
        fogColor: 0x1e2040,
        fogDensity: 0.0066,
        sunColor: 0x93c5fd,
        sunIntensity: 1.65,
        hemiSky: 0x67e8f9,
        hemiGround: 0x16142e,
        hemiIntensity: 0.76,
        rimColor: 0x38bdf8,
        headlightIntensity: 48,
        exposure: 1.16,
      },
      village: {
        fogColor: 0x2e233b,
        fogDensity: 0.0048,
        sunColor: 0xfbbf24,
        sunIntensity: 2.05,
        hemiSky: 0xfca5a5,
        hemiGround: 0x432818,
        hemiIntensity: 0.85,
        rimColor: 0xf59e0b,
        headlightIntensity: 24,
        exposure: 1.14,
      },
    },
  },
  canyon: {
    id: 'canyon',
    name: 'Кристальный каньон',
    subtitle: 'Глубокое ущелье, ледяные арки и светящиеся пещеры',
    length: 4100,
    slope: 0.26,
    rockCount: 92,
    rampSpacing: 285,
    frostMultiplier: 1.45,
    difficultyLabel: 'Эксперт',
    fogColor: 0x102c44,
    fogDensity: 0.0058,
    sunColor: 0x7dd3fc,
    sunIntensity: 1.9,
    hemiSky: 0x67e8f9,
    hemiGround: 0x0c1b2e,
    snowCenterColor: 0xe6f8ff,
    snowBankColor: 0x76b8e0,
    snowRidgeColor: 0x173754,
    skyMode: 3,
    zoneCutoffs: [0.22, 0.78],
    zones: {
      plateau: {
        fogColor: 0x99cce8,
        fogDensity: 0.0048,
        sunColor: 0xdbeafe,
        sunIntensity: 2.15,
        hemiSky: 0xbae6fd,
        hemiGround: 0x1e3a5f,
        hemiIntensity: 0.86,
        rimColor: 0x38bdf8,
        headlightIntensity: 16,
        exposure: 1.1,
      },
      canyon: {
        fogColor: 0x0a253b,
        fogDensity: 0.0072,
        sunColor: 0x67e8f9,
        sunIntensity: 1.45,
        hemiSky: 0x22d3ee,
        hemiGround: 0x071526,
        hemiIntensity: 0.76,
        rimColor: 0x2dd4bf,
        headlightIntensity: 68,
        exposure: 1.2,
      },
      village: {
        fogColor: 0x1d2b44,
        fogDensity: 0.005,
        sunColor: 0xfdba74,
        sunIntensity: 1.8,
        hemiSky: 0x93c5fd,
        hemiGround: 0x3c2416,
        hemiIntensity: 0.82,
        rimColor: 0xfbbf24,
        headlightIntensity: 32,
        exposure: 1.16,
      },
    },
  },
  village: {
    id: 'village',
    name: 'Вечерний курорт',
    subtitle: 'Альпийская деревня, тёплые фонари и деревянные арки',
    length: 3950,
    slope: 0.24,
    rockCount: 74,
    rampSpacing: 315,
    frostMultiplier: 1.25,
    difficultyLabel: 'Лёгкий',
    fogColor: 0x24314f,
    fogDensity: 0.0047,
    sunColor: 0xffb366,
    sunIntensity: 2.05,
    hemiSky: 0x93c5fd,
    hemiGround: 0x3d2518,
    snowCenterColor: 0xf8f3ee,
    snowBankColor: 0x9cb4d6,
    snowRidgeColor: 0x333c57,
    skyMode: 4,
    zoneCutoffs: [0.24, 0.48],
    zones: {
      plateau: {
        fogColor: 0x7c97c2,
        fogDensity: 0.0044,
        sunColor: 0xffd199,
        sunIntensity: 2.0,
        hemiSky: 0xc7d2fe,
        hemiGround: 0x2b364d,
        hemiIntensity: 0.8,
        rimColor: 0xfdba74,
        headlightIntensity: 10,
        exposure: 1.04,
      },
      canyon: {
        fogColor: 0x162b46,
        fogDensity: 0.0062,
        sunColor: 0x93c5fd,
        sunIntensity: 1.55,
        hemiSky: 0x67e8f9,
        hemiGround: 0x111d33,
        hemiIntensity: 0.78,
        rimColor: 0x38bdf8,
        headlightIntensity: 42,
        exposure: 1.16,
      },
      village: {
        fogColor: 0x1f2740,
        fogDensity: 0.0047,
        sunColor: 0xffa94d,
        sunIntensity: 1.9,
        hemiSky: 0x818cf8,
        hemiGround: 0x4a2a16,
        hemiIntensity: 0.86,
        rimColor: 0xfbbf24,
        headlightIntensity: 28,
        exposure: 1.18,
      },
    },
  },
  expedition: {
    id: 'expedition',
    name: 'Экспедиция: Ледяное озеро',
    subtitle: 'Тимберлайн, скальный коридор, замёрзшее озеро и вершинный хребет',
    length: 4300,
    slope: 0.27,
    rockCount: 98,
    rampSpacing: 295,
    frostMultiplier: 1.5,
    difficultyLabel: 'Эксперт',
    fogColor: 0xcfe5f7,
    fogDensity: 0.0048,
    sunColor: 0xfff1c8,
    sunIntensity: 2.45,
    hemiSky: 0xdbeafe,
    hemiGround: 0x263449,
    snowCenterColor: 0xf7fbff,
    snowBankColor: 0xb7d2ef,
    snowRidgeColor: 0x364a66,
    skyMode: 0,
    zoneCutoffs: [0.28, 0.88],
    zoneLabels: {
      plateau: 'Тимберлайн-траверс',
      canyon: 'Ледяное озеро',
      village: 'Вершинный хребет',
    },
    zoneShortLabels: {
      plateau: 'Траверс',
      canyon: 'Озеро',
      village: 'Хребет',
    },
    zones: {
      plateau: {
        fogColor: 0xd9eafa,
        fogDensity: 0.0042,
        sunColor: 0xffedc2,
        sunIntensity: 2.45,
        hemiSky: 0xdbeafe,
        hemiGround: 0x263449,
        hemiIntensity: 0.9,
        rimColor: 0x7dd3fc,
        headlightIntensity: 0,
        exposure: 1.08,
      },
      canyon: {
        fogColor: 0x173a56,
        fogDensity: 0.0064,
        sunColor: 0xa5f3fc,
        sunIntensity: 1.65,
        hemiSky: 0x67e8f9,
        hemiGround: 0x0d2036,
        hemiIntensity: 0.78,
        rimColor: 0x38bdf8,
        headlightIntensity: 48,
        exposure: 1.17,
      },
      village: {
        fogColor: 0x2b3554,
        fogDensity: 0.0046,
        sunColor: 0xffc47e,
        sunIntensity: 2.0,
        hemiSky: 0x93c5fd,
        hemiGround: 0x33241d,
        hemiIntensity: 0.84,
        rimColor: 0xfbbf24,
        headlightIntensity: 26,
        exposure: 1.15,
      },
    },
  }
};

export function getTodaySeed(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export function hashSeed(seedStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface DailyGoalDefinition {
  type: DailyGoalType;
  title: string;
  target: number;
  rewardFrost: number;
  rewardCrystals: number;
  usesMeters: boolean;
}

export function getDailyGoal(seed: string): DailyGoalDefinition {
  const goals: DailyGoalDefinition[] = [
    {
      type: 'crystals',
      title: 'Собери 6 кристаллов',
      target: 6,
      rewardFrost: 120,
      rewardCrystals: 1,
      usesMeters: false,
    },
    {
      type: 'ice_rut',
      title: 'Проедь 140 м по ледяной колее',
      target: 140,
      rewardFrost: 150,
      rewardCrystals: 1,
      usesMeters: true,
    },
    {
      type: 'tricks',
      title: 'Выполни 2 трюка с трамплина',
      target: 2,
      rewardFrost: 140,
      rewardCrystals: 1,
      usesMeters: false,
    },
    {
      type: 'overtakes',
      title: 'Обгони 2 призрака в слипстриме',
      target: 2,
      rewardFrost: 160,
      rewardCrystals: 1,
      usesMeters: false,
    },
  ];
  return goals[hashSeed(`daily-goal:${seed}`) % goals.length];
}

export function normalizeDailyGoalState(raw: unknown): DailyGoalState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { date: '', progress: 0, completed: false };
  }
  const value = raw as Partial<DailyGoalState>;
  return {
    date: typeof value.date === 'string' ? value.date : '',
    progress: Number.isFinite(value.progress) ? Math.max(0, Math.min(9999, Number(value.progress))) : 0,
    completed: value.completed === true,
  };
}

export function getDailyGoalStateForDate(state: DailyGoalState | undefined, date: string): DailyGoalState {
  const normalized = normalizeDailyGoalState(state);
  if (normalized.date !== date) return { date, progress: 0, completed: false };
  return normalized;
}


export function getCreditableRunRewards(
  summary: Pick<RunSummary, 'isOnlineDuel' | 'frostTotal' | 'crystalsEarned'>
): { frost: number; crystals: number } {
  if (summary.isOnlineDuel) return { frost: 0, crystals: 0 };
  return { frost: summary.frostTotal, crystals: summary.crystalsEarned };
}

export function advanceDailyGoal(
  state: DailyGoalState | undefined,
  date: string,
  summary: RunSummary
): { state: DailyGoalState; newlyCompleted: boolean; goal: DailyGoalDefinition } {
  const goal = getDailyGoal(date);
  const current = getDailyGoalStateForDate(state, date);
  const metric =
    goal.type === 'crystals'
      ? summary.crystalsEarned
      : goal.type === 'ice_rut'
        ? summary.iceRutMeters
        : goal.type === 'tricks'
          ? summary.tricksDone
          : summary.ghostSlipstreamOvertakes ?? 0;

  if (current.completed) {
    return { state: current, newlyCompleted: false, goal };
  }

  const progress = Math.min(goal.target, current.progress + Math.max(0, metric));
  const completed = progress >= goal.target;
  return {
    state: { date, progress, completed },
    newlyCompleted: completed,
    goal,
  };
}

export function normalizeDailyGiftState(raw: unknown): DailyGiftState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { lastClaimDate: '', streak: 0 };
  }
  const value = raw as Partial<DailyGiftState>;
  return {
    lastClaimDate: typeof value.lastClaimDate === 'string' ? value.lastClaimDate : '',
    streak: Number.isFinite(value.streak) ? Math.max(0, Math.min(999, Number(value.streak))) : 0,
  };
}

function isPreviousUtcDate(previous: string, current: string): boolean {
  const prevMs = Date.parse(`${previous}T00:00:00Z`);
  const currentMs = Date.parse(`${current}T00:00:00Z`);
  return Number.isFinite(prevMs) && Number.isFinite(currentMs) && currentMs - prevMs === 86_400_000;
}

export function getDailyGiftReward(streak: number): { frost: number; crystals: number } {
  const safeStreak = Math.max(1, Math.min(30, streak));
  return {
    frost: 70 + Math.min(6, safeStreak - 1) * 20,
    crystals: safeStreak % 3 === 0 ? 2 : 1,
  };
}

export function getDailyGiftPreview(
  state: DailyGiftState | undefined,
  date: string
): { streak: number; reward: { frost: number; crystals: number }; claimed: boolean } {
  const current = normalizeDailyGiftState(state);
  if (current.lastClaimDate === date) {
    return { streak: current.streak, reward: getDailyGiftReward(current.streak), claimed: true };
  }
  const streak = isPreviousUtcDate(current.lastClaimDate, date) ? current.streak + 1 : 1;
  return { streak, reward: getDailyGiftReward(streak), claimed: false };
}

export function claimDailyGift(
  state: DailyGiftState | undefined,
  date: string
): { state: DailyGiftState; reward: { frost: number; crystals: number }; alreadyClaimed: boolean } {
  const current = normalizeDailyGiftState(state);
  if (current.lastClaimDate === date) {
    return { state: current, reward: { frost: 0, crystals: 0 }, alreadyClaimed: true };
  }
  const streak = isPreviousUtcDate(current.lastClaimDate, date) ? current.streak + 1 : 1;
  const next = { lastClaimDate: date, streak };
  return { state: next, reward: getDailyGiftReward(streak), alreadyClaimed: false };
}

export function createRng(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTrackCurveParams(seedStr: string, trackId: TrackModeId = 'glacier') {
  const rng = createRng(hashSeed(`${seedStr}_${trackId}`));
  const curveScale =
    trackId === 'peak'
      ? 1.22
      : trackId === 'canyon'
        ? 1.16
        : trackId === 'expedition'
          ? 1.34
          : trackId === 'aurora'
            ? 1.12
            : trackId === 'village'
              ? 1.04
              : 1.0;
  return {
    amp1: (12 + rng() * 10) * curveScale,
    freq1: 0.0042 + rng() * 0.0014,
    amp2: (6 + rng() * 6) * curveScale,
    freq2: 0.0095 + rng() * 0.0025,
    phase: rng() * Math.PI * 2,
    rutAmp: 4.8 + rng() * 2.4,
    rutFreq: 0.015 + rng() * 0.006,
    rutPhase: rng() * Math.PI * 2,
    slope: TRACK_CONFIGS[trackId].slope,
  };
}

export type TrackCurveParams = ReturnType<typeof getTrackCurveParams>;

export function trackCenterX(z: number, p: TrackCurveParams): number {
  const fade = Math.min(1, z / 140);
  return (
    fade *
    (Math.sin(z * p.freq1 + p.phase) * p.amp1 +
      Math.cos(z * p.freq2 + p.phase * 0.7) * p.amp2)
  );
}

export function trackElevationY(z: number, p: TrackCurveParams): number {
  return (
    -z * p.slope +
    Math.sin(z * 0.012 + p.phase) * 3.6 +
    Math.cos(z * 0.029) * 1.4
  );
}

export function iceRutOffsetX(z: number, p: TrackCurveParams): number {
  const fade = Math.min(1, z / 90);
  return fade * Math.sin(z * p.rutFreq + p.rutPhase) * p.rutAmp;
}

export const SLED_SKINS: Record<SledSkinId, SledSkin> = {
  classic_wood: {
    id: 'classic_wood',
    name: 'Кедровый Боб',
    subtitle: 'Классические лакированные сани',
    priceFrost: 0,
    hullColor: 0x9a4e26,
    accentColor: 0xe11d48,
    runnerColor: 0xdbeafe,
    parkaColor: 0xdc2626,
    scarfColor: 0xfef08a,
    hullRoughness: 0.35,
    hullMetalness: 0.08,
    bonusLabel: 'Стандарт',
    speedBonus: 0,
    personality: 'Спокойный старожил трасс: не торопится, но держит линию бережно.',
    trailColor: 0xbae6fd,
    trailLabel: 'свежий резанный след',
  },
  arctic_carbon: {
    id: 'arctic_carbon',
    name: 'Арктик Карбон',
    subtitle: 'Карбоновый обтекатель для льда',
    priceFrost: 450,
    hullColor: 0x1e293b,
    accentColor: 0x38bdf8,
    runnerColor: 0xf8fafc,
    parkaColor: 0x0284c7,
    scarfColor: 0x7dd3fc,
    hullRoughness: 0.28,
    hullMetalness: 0.55,
    bonusLabel: 'Косметика · без бонуса к скорости',
    speedBonus: 0,
    personality: 'Тихий точный резец: любит голубую колею и ровные входы в каньон.',
    trailColor: 0x7dd3fc,
    trailLabel: 'голубой карбоновый след',
  },
  olympic_gold: {
    id: 'olympic_gold',
    name: 'Золотой Олимпиец',
    subtitle: 'Сплав лиги чемпионов',
    priceFrost: 1050,
    priceCrystals: 24,
    hullColor: 0xd97706,
    accentColor: 0xfef08a,
    runnerColor: 0xffffff,
    parkaColor: 0x111827,
    scarfColor: 0xfbbf24,
    hullRoughness: 0.16,
    hullMetalness: 0.88,
    bonusLabel: 'Косметика · без бонуса к скорости',
    speedBonus: 0,
    personality: 'Торжественный чемпион: греет площадь золотой полосой после финиша.',
    trailColor: 0xfde68a,
    trailLabel: 'золотой призовой след',
  },
  cyber_skiff: {
    id: 'cyber_skiff',
    name: 'Ледяная Валькирия',
    subtitle: 'Титан + ледяные полозья',
    priceFrost: 2200,
    priceCrystals: 48,
    priceStars: 150,
    hullColor: 0x0f172a,
    accentColor: 0x22d3ee,
    runnerColor: 0x67e8f9,
    parkaColor: 0xf8fafc,
    scarfColor: 0x06b6d4,
    hullRoughness: 0.14,
    hullMetalness: 0.92,
    bonusLabel: 'Косметика · без бонуса к скорости',
    speedBonus: 0,
    personality: 'Смелая северная птица: обожает сальто, волну и холодный боковой ветер.',
    trailColor: 0x67e8f9,
    trailLabel: 'неоновый след Валькирии',
  },
};

export function getUpgradeCost(level: number): number {
  const costs = [0, 120, 260, 480, 820, 0];
  return costs[level] ?? 999;
}

export function buildClubGhosts(seedStr: string, trackId: TrackModeId = 'glacier'): GhostRun[] {
  const cfg = TRACK_CONFIGS[trackId];
  const p = getTrackCurveParams(seedStr, trackId);
  const timeScale = cfg.length / 2600;
  const specs: Array<{
    id: string;
    name: string;
    handle: string;
    skinId: SledSkinId;
    finishTime: number;
    rutFollow: number;
    phaseOffset: number;
    paceExponent?: number;
  }> = [
    {
      id: 'ghost_club_1',
      name: 'Макс Ледокол',
      handle: '@max_ice',
      skinId: 'olympic_gold',
      finishTime: Number((36.8 * timeScale).toFixed(2)),
      rutFollow: 0.92,
      phaseOffset: 0.2,
    },
    {
      id: 'ghost_club_2',
      name: 'Кира Вьюга',
      handle: '@kira_snow',
      skinId: 'arctic_carbon',
      finishTime: Number((39.9 * timeScale).toFixed(2)),
      rutFollow: 0.72,
      phaseOffset: 1.4,
    },
    {
      id: 'ghost_club_3',
      name: 'Дэн Карвинг',
      handle: '@den_carve',
      skinId: 'classic_wood',
      finishTime: Number((43.5 * timeScale).toFixed(2)),
      rutFollow: 0.55,
      phaseOffset: 2.6,
    },
    {
      id: 'ghost_club_4',
      name: 'Алина Пик',
      handle: '@alina_peak',
      skinId: 'arctic_carbon',
      finishTime: Number((52.5 * timeScale).toFixed(2)),
      rutFollow: 0.38,
      phaseOffset: 3.8,
      paceExponent: 0.9,
    },
  ];

  return specs.map((sp) => {
    const samples: GhostSample[] = [];
    const steps = 135;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const t = frac * sp.finishTime;
      const zFrac = Math.pow(frac, sp.paceExponent ?? 1.03);
      const z = zFrac * cfg.length;
      const rutX = iceRutOffsetX(z, p);
      const wobble = Math.sin(frac * 18 + sp.phaseOffset) * (1.8 * (1 - sp.rutFollow * 0.7));
      const x = rutX * sp.rutFollow + wobble;
      const nextRut = iceRutOffsetX(z + 10, p);
      const roll = Math.max(-0.45, Math.min(0.45, (nextRut - rutX) * 0.14));
      samples.push({ t, z, x, roll });
    }
    return {
      id: sp.id,
      racerName: sp.name,
      handle: sp.handle,
      skinId: sp.skinId,
      finishTime: sp.finishTime,
      seed: seedStr,
      trackId,
      isSyntheticClub: true,
      samples,
    };
  });
}

export function createInitialQuests(): QuestItem[] {
  return [
    {
      id: 'q_ice',
      title: 'Пролети 900 м по ледяной колее',
      target: 900,
      progress: 0,
      rewardFrost: 180,
      rewardCrystals: 2,
      claimed: false,
      type: 'ice_meters',
    },
    {
      id: 'q_tricks',
      title: 'Выполни 4 трюка с трамплина',
      target: 4,
      progress: 0,
      rewardFrost: 150,
      rewardCrystals: 2,
      claimed: false,
      type: 'tricks',
    },
    {
      id: 'q_overtake',
      title: 'Обгони 3 призрака в слипстриме',
      target: 3,
      progress: 0,
      rewardFrost: 240,
      rewardCrystals: 3,
      claimed: false,
      type: 'overtakes',
    },
    {
      id: 'q_share',
      title: 'Приведи друга по своей ссылке',
      target: 1,
      progress: 0,
      rewardFrost: 300,
      rewardCrystals: 5,
      claimed: false,
      type: 'share',
    },
  ];
}

export interface VillageRestorationNode {
  id: VillageNodeId;
  title: string;
  description: string;
  unlockHint: string;
}

export const VILLAGE_RESTORATION_NODES: VillageRestorationNode[] = [
  {
    id: 'lit_lanterns',
    title: 'Первые огни',
    description: 'Тёплые фонари встречают каждый финиш.',
    unlockHint: 'Заверши любой спуск',
  },
  {
    id: 'cocoa_stall',
    title: 'Какао-стойка',
    description: 'У финиша появляется стойка с горячим какао.',
    unlockHint: 'Заверши 2 спуска',
  },
  {
    id: 'bridge_repair',
    title: 'Мост через ручей',
    description: 'Жители снова проходят к финишной площади короткой дорогой.',
    unlockHint: 'Финишируй в каньоне',
  },
  {
    id: 'tree_decor',
    title: 'Ёлка у финиша',
    description: 'Собранные кристаллы становятся огоньками на деревенской ёлке.',
    unlockHint: 'Собери 8 кристаллов за один спуск',
  },
  {
    id: 'resident_returns',
    title: 'Первый житель вернулся',
    description: 'На площади снова кто-то ждёт гонщиков.',
    unlockHint: 'Поставь личный рекорд',
  },
  {
    id: 'tower_bell',
    title: 'Колокол башни',
    description: 'Башня встречает финишёров вечерним светом.',
    unlockHint: 'Финишируй в деревенском курорте',
  },
  {
    id: 'firewood_stack',
    title: 'Запас дров',
    description: 'У домов появляются аккуратные поленницы для тёплых вечеров.',
    unlockHint: 'Проедь 120 м по ледяной колее за спуск',
  },
  {
    id: 'market_awning',
    title: 'Рыночный навес',
    description: 'Маленькая ярмарка открывается у финишной площади.',
    unlockHint: 'Заверши 5 спусков',
  },
  {
    id: 'star_garland',
    title: 'Звёздная гирлянда',
    description: 'Над финишем загорается гирлянда северного сияния.',
    unlockHint: 'Финишируй под северным сиянием',
  },
  {
    id: 'bench_circle',
    title: 'Скамейки у костра',
    description: 'После трюкового финиша есть где собраться и обсудить линию.',
    unlockHint: 'Выполни трюк и финишируй',
  },
  {
    id: 'rink_lights',
    title: 'Огни катка',
    description: 'Детский каток рядом с трассой снова светится вечером.',
    unlockHint: 'Финишируй на пике',
  },
  {
    id: 'village_square',
    title: 'Живая площадь',
    description: 'Финишная площадь становится тёплым центром деревни.',
    unlockHint: 'Поставь рекорды на 3 трассах и заверши 7 спусков',
  },
];

export interface VillageResident {
  id: 'mira' | 'timur' | 'aya' | 'sayan';
  name: string;
  role: string;
  color: string;
  request: string;
  thanks: string;
  nodes: VillageNodeId[];
}

export const VILLAGE_RESIDENTS: VillageResident[] = [
  {
    id: 'mira',
    name: 'Мира',
    role: 'хранительница огней',
    color: '#f59e0b',
    request: 'Привези огоньки с северной трассы — без них финиш ночью совсем серый.',
    thanks: 'Смотри, лёд снова светится тёплым! Деревня стала ближе.',
    nodes: ['lit_lanterns', 'tree_decor', 'star_garland'],
  },
  {
    id: 'timur',
    name: 'Тимур',
    role: 'плотник с моста',
    color: '#38bdf8',
    request: 'Покажи ровную линию по колее — тогда смело чинить короткую дорогу через ручей.',
    thanks: 'Доски легли ровно. Теперь до финиша можно добраться без обхода.',
    nodes: ['bridge_repair', 'firewood_stack', 'bench_circle'],
  },
  {
    id: 'aya',
    name: 'Ая',
    role: 'хозяйка какао-стойки',
    color: '#fb7185',
    request: 'Привези жар скорости и хорошие истории — гонщики должны возвращаться к площади.',
    thanks: 'Пахнет какао! После такого финиша у площади снова есть повод собраться.',
    nodes: ['cocoa_stall', 'market_awning', 'village_square'],
  },
  {
    id: 'sayan',
    name: 'Саян',
    role: 'старейшина башни',
    color: '#a78bfa',
    request: 'Верни деревне уверенных гонщиков — рекорд и чистые вершины услышит даже колокол.',
    thanks: 'Колокол молчал недолго. Хорошая линия всегда возвращает людей домой.',
    nodes: ['resident_returns', 'tower_bell', 'rink_lights'],
  },
];

export function getVillageResidentForNode(nodeId: VillageNodeId): VillageResident {
  return VILLAGE_RESIDENTS.find((resident) => resident.nodes.includes(nodeId)) ?? VILLAGE_RESIDENTS[0];
}

export function evaluateVillageRestoration(profile: PlayerProfile, summary: RunSummary): VillageRestorationNode[] {
  const unlocked = new Set<VillageNodeId>(profile.restoredVillageNodes || []);
  const totalRunsAfter = profile.totalRuns + 1;
  const countsAsSoloRecord = !summary.isOnlineDuel;
  const verifiedBestTimesAfter = {
    ...profile.verifiedBestTimes,
    [summary.trackId]:
      countsAsSoloRecord &&
      (profile.verifiedBestTimes?.[summary.trackId] === null ||
        summary.finishTime < (profile.verifiedBestTimes?.[summary.trackId] ?? Infinity))
        ? summary.finishTime
        : profile.verifiedBestTimes?.[summary.trackId] ?? null,
  };
  const tracksWithVerifiedBest = Object.values(verifiedBestTimesAfter).filter((time) => time != null).length;
  const isVerifiedSoloRecord =
    countsAsSoloRecord &&
    (profile.verifiedBestTimes?.[summary.trackId] == null ||
      summary.finishTime < (profile.verifiedBestTimes?.[summary.trackId] ?? Infinity));

  const isUnlocked = (id: VillageNodeId): boolean => {
    switch (id) {
      case 'lit_lanterns':
        return true;
      case 'cocoa_stall':
        return totalRunsAfter >= 2;
      case 'bridge_repair':
        return summary.trackId === 'canyon' || profile.bestTimes?.canyon != null;
      case 'tree_decor':
        return summary.crystalsEarned >= 8;
      case 'resident_returns':
        return isVerifiedSoloRecord;
      case 'tower_bell':
        return summary.trackId === 'village' || profile.bestTimes?.village != null;
      case 'firewood_stack':
        return summary.iceRutMeters >= 120;
      case 'market_awning':
        return totalRunsAfter >= 5;
      case 'star_garland':
        return summary.trackId === 'aurora' || profile.bestTimes?.aurora != null;
      case 'bench_circle':
        return summary.tricksDone >= 1;
      case 'rink_lights':
        return summary.trackId === 'peak' || profile.bestTimes?.peak != null;
      case 'village_square':
        return totalRunsAfter >= 7 && tracksWithVerifiedBest >= 3;
    }
  };

  return VILLAGE_RESTORATION_NODES.filter((node) => !unlocked.has(node.id) && isUnlocked(node.id)).slice(0, 1);
}

export function createDefaultProfile(identity: { id: string; name: string; handle: string }): PlayerProfile {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: identity.id,
    name: identity.name,
    handle: identity.handle,
    frostBalance: 320,
    crystalsBalance: 4,
    starsPassActive: false,
    bestTime: null,
    bestTimes: {
      glacier: null,
      aurora: null,
      peak: null,
      canyon: null,
      village: null,
      expedition: null,
    },
    verifiedBestTime: null,
    verifiedBestTimes: {
      glacier: null,
      aurora: null,
      peak: null,
      canyon: null,
      village: null,
      expedition: null,
    },
    raceHistory: {
      glacier: [],
      aurora: [],
      peak: [],
      canyon: [],
      village: [],
      expedition: [],
    },
    masteryBadges: {
      glacier: [],
      aurora: [],
      peak: [],
      canyon: [],
      village: [],
      expedition: [],
    },
    selectedTrack: 'glacier',
    bestGhosts: {},
    masterGhosts: {},
    totalRuns: 0,
    masterLineEnabled: false,
    selectedSkin: 'classic_wood',
    unlockedSkins: ['classic_wood'],
    upgrades: {
      runners: 1,
      edges: 1,
      booster: 1,
    },
    quests: createInitialQuests(),
    squad: [],
    muted: false,
    restoredVillageNodes: [],
    dailyGoal: { date: '', progress: 0, completed: false },
    dailyGift: { lastClaimDate: '', streak: 0 },
  };
}

export function buildDailyLeaderboard(profile: PlayerProfile): LeaderboardEntry[] {
  const trackId = profile.selectedTrack || 'glacier';
  const entries: LeaderboardEntry[] = buildClubGhosts('training_leaderboard', trackId).map((ghost) => ({
    id: ghost.id,
    name: ghost.racerName,
    handle: 'тренировочный призрак',
    bestTime: ghost.finishTime,
    skinId: ghost.skinId,
  }));

  const trackBest = profile.verifiedBestTimes?.[trackId] ?? (trackId === 'glacier' ? profile.verifiedBestTime : null);
  if (trackBest !== null) {
    entries.push({
      id: profile.id,
      name: profile.name,
      handle: profile.handle,
      bestTime: trackBest,
      skinId: profile.selectedSkin,
      isPlayer: true,
    });
  }

  entries.sort((a, b) => a.bestTime - b.bestTime);
  return entries;
}
