import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flag,
  Gem,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { BottomPanels } from './components/BottomPanels';
import { PostRunModal } from './components/PostRunModal';
import { RaceHud } from './components/RaceHud';
import { SledViewport } from './components/SledViewport';
import {
  PROFILE_SCHEMA_VERSION,
  SLED_SKINS,
  TRACK_CONFIGS,
  getZoneLabel,
  getZoneShortLabel,
  VILLAGE_RESTORATION_NODES,
  advanceDailyGoal,
  buildClubGhosts,
  claimDailyGift,
  createDefaultProfile,
  evaluateMasteryChallenges,
  evaluateVillageRestoration,
  getTodaySeed,
  getUpgradeCost,
  getCreditableRunRewards,
  normalizeDailyGiftState,
  normalizeDailyGoalState,
  type VillageRestorationNode,
} from './data/gameData';
import { getRecoverableRoomCode, multiplayerClient } from './services/multiplayerClient';
import { loadReferralStatus, loadServerProfile, reportReferralOpen, saveServerProfile } from './services/profileClient';
import {
  ActiveTab,
  GamePhase,
  GhostRun,
  LiveTelemetry,
  PlayerProfile,
  RunSummary,
  SledSkinId,
  TrackModeId,
  UpgradeLevels,
  VillageNodeId,
} from './types/game';
import { LiveRivalTelemetry, OnlineRaceRecoverySnapshot, RoomResultEntry, RoomStatePayload } from './types/multiplayer';
import { soundEngine } from './utils/sound';
import { advanceTutorialStep, shouldHideCompletedTutorial, type TutorialStep } from './utils/tutorial';
import { formatRuCount, pluralizeRu } from './utils/format';
import {
  decodeChallengeToken,
  fetchShortChallenge,
  getTelegramUserIdentity,
  getTelegramWebApp,
  hapticImpact,
  hapticNotify,
  hapticSelection,
  initTelegramApp,
  isTelegramVersionAtLeast,
  parseLaunchDeepLink,
} from './utils/telegram';

const STORAGE_KEY = 'ice_chute_tg_profile_v1';
const STORAGE_UPDATED_KEY = 'ice_chute_tg_profile_v1_updated_at';
const STORAGE_CLOUD_UNKNOWN_KEY = 'ice_chute_tg_profile_cloud_unknown';
const ONLINE_RACE_COUNTDOWN_SECONDS = 2.6;

function buildInitialTelemetry(trackId: TrackModeId, isOnlineDuel = false): LiveTelemetry {
  return {
    speedKmh: 0,
    distance: 0,
    totalDistance: TRACK_CONFIGS[trackId].length,
    elapsedTime: 0,
    nitroCharge: 45,
    nitroActive: false,
    nitroActivations: 0,
    iceRutMeters: 0,
    onIceRut: false,
    inSlipstream: false,
    slipstreamTargetName: null,
    airborne: false,
    flipsDoneThisJump: 0,
    tricksDone: 0,
    overtakes: 0,
    frostEarned: 0,
    crystalsEarned: 0,
    comboCount: 1,
    feverMode: false,
    waveCharge: 35,
    isOnlineDuel,
    incomingWaveFlash: 0,
    countdown: 3,
    bannerEvent: null,
    foxLine: null,
    rankPosition: 1,
    totalRacers: isOnlineDuel ? 2 : 5,
    gapMeters: 0,
    playerX: 0,
    zonePhase: 'plateau',
    zoneLabel: getZoneLabel(trackId, 'plateau'),
    zoneShortLabel: getZoneShortLabel(trackId, 'plateau'),
  };
}

function profileProgressionFingerprint(profile: PlayerProfile): string {
  const { selectedTrack: _selectedTrack, ...progression } = profile;
  return JSON.stringify(progression);
}

const MAX_STORED_GHOST_SAMPLES = 96;

function compactGhostForProfile(ghost: GhostRun): GhostRun {
  if (ghost.isCompacted && ghost.samples.length <= MAX_STORED_GHOST_SAMPLES) return ghost;
  const lastSampleIndex = ghost.samples.length - 1;
  const stride =
    ghost.samples.length <= MAX_STORED_GHOST_SAMPLES
      ? 1
      : Math.ceil((ghost.samples.length - 1) / (MAX_STORED_GHOST_SAMPLES - 1));
  const retainedSamples = ghost.samples.filter((_, index) => index % stride === 0);
  const lastSample = ghost.samples[lastSampleIndex];
  if (lastSample && retainedSamples[retainedSamples.length - 1] !== lastSample) {
    if (retainedSamples.length >= MAX_STORED_GHOST_SAMPLES) {
      retainedSamples[retainedSamples.length - 1] = lastSample;
    } else {
      retainedSamples.push(lastSample);
    }
  }
  return {
    ...ghost,
    isCompacted: true,
    finishTime: Number(ghost.finishTime.toFixed(2)),
    samples: retainedSamples
      .map((sample) => ({
        t: Number(sample.t.toFixed(2)),
        z: Number(sample.z.toFixed(2)),
        x: Number(sample.x.toFixed(3)),
        roll: Number(sample.roll.toFixed(3)),
      })),
  };
}

type LegacyGhostProfileFields = {
  bestGhost?: GhostRun | null;
  latestGhost?: GhostRun | null;
  ticketsLeft?: number;
};

function normalizeBestGhosts(
  storedGhosts: PlayerProfile['bestGhosts'] | undefined,
  legacyGhosts: Array<GhostRun | null | undefined>
): PlayerProfile['bestGhosts'] {
  const normalized: PlayerProfile['bestGhosts'] = {};
  const addGhost = (ghost: GhostRun | null | undefined) => {
    if (!ghost) return;
    const trackId = ghost.trackId || 'glacier';
    if (!(trackId in TRACK_CONFIGS)) return;
    const compacted = compactGhostForProfile(ghost);
    const existing = normalized[trackId];
    if (!existing || compacted.finishTime < existing.finishTime) {
      normalized[trackId] = compacted;
    }
  };

  Object.values(storedGhosts || {}).forEach(addGhost);
  legacyGhosts.forEach(addGhost);
  return normalized;
}

function normalizeMasterGhosts(
  storedGhosts: PlayerProfile['masterGhosts'] | undefined,
  legacyGhosts: Array<GhostRun | null | undefined>
): PlayerProfile['masterGhosts'] {
  const currentSeed = getTodaySeed();
  const normalized: PlayerProfile['masterGhosts'] = {};
  const addGhost = (ghost: GhostRun | null | undefined) => {
    if (!ghost) return;
    const trackId = ghost.trackId || 'glacier';
    if (!(trackId in TRACK_CONFIGS)) return;
    const compacted = compactGhostForProfile(ghost);
    const existing = normalized[trackId];
    const candidateIsCurrent = compacted.seed === currentSeed;
    const existingIsCurrent = existing?.seed === currentSeed;
    if (
      !existing ||
      (candidateIsCurrent && !existingIsCurrent) ||
      (candidateIsCurrent === existingIsCurrent && compacted.finishTime < existing.finishTime)
    ) {
      normalized[trackId] = compacted;
    }
  };

  Object.values(storedGhosts || {}).forEach(addGhost);
  legacyGhosts.forEach(addGhost);
  return normalized;
}

function normalizeProfileSnapshot(
  parsed: PlayerProfile,
  defaults: PlayerProfile,
  identity: ReturnType<typeof getTelegramUserIdentity>,
  preferredTrack?: TrackModeId
): PlayerProfile {
  const legacyFields = parsed as PlayerProfile & LegacyGhostProfileFields;
  const {
    bestGhost: legacyBestGhost,
    latestGhost: legacyLatestGhost,
    ticketsLeft: _legacyTicketsLeft,
    ...parsedWithoutLegacyGhosts
  } = legacyFields;
  const storedMasterGhosts = Object.values(parsed.masterGhosts || {});
  const bestGhosts = normalizeBestGhosts(parsed.bestGhosts, [legacyBestGhost, ...storedMasterGhosts]);
  const masterGhosts = normalizeMasterGhosts(parsed.masterGhosts, [legacyLatestGhost, legacyBestGhost]);
  const migratedVerifiedBestTimes = parsed.schemaVersion === 2 ? parsed.bestTimes : parsed.verifiedBestTimes;
  const migratedVerifiedBestTime = parsed.schemaVersion === 2 ? parsed.bestTime : parsed.verifiedBestTime;
  return {
    ...defaults,
    ...parsedWithoutLegacyGhosts,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: identity.id,
    bestTimes: {
      ...defaults.bestTimes,
      ...(parsed.bestTimes || {}),
    },
    verifiedBestTime: migratedVerifiedBestTime ?? defaults.verifiedBestTime,
    verifiedBestTimes: {
      ...defaults.verifiedBestTimes,
      ...(migratedVerifiedBestTimes || {}),
    },
    raceHistory: {
      ...defaults.raceHistory,
      ...(parsed.raceHistory || {}),
    },
    masteryBadges: {
      ...defaults.masteryBadges,
      ...(parsed.masteryBadges || {}),
    },
    selectedTrack: preferredTrack || parsed.selectedTrack || 'glacier',
    name: identity.isTelegram ? identity.name : parsed.name || identity.name,
    handle: identity.isTelegram ? identity.handle : identity.handle,
    bestGhosts,
    masterGhosts,
    squad: (parsed.squad || []).filter((member) => member.verified === true),
    starsPassActive: false,
    restoredVillageNodes: Array.isArray(parsed.restoredVillageNodes)
      ? parsed.restoredVillageNodes.filter((nodeId): nodeId is VillageNodeId =>
          VILLAGE_RESTORATION_NODES.some((node) => node.id === nodeId)
        )
      : defaults.restoredVillageNodes,
    dailyGoal: normalizeDailyGoalState(parsed.dailyGoal),
    dailyGift: normalizeDailyGiftState(parsed.dailyGift),
  };
}

export default function App() {
  const [dailySeed, setDailySeed] = useState(() => getTodaySeed());
  const identity = useMemo(() => getTelegramUserIdentity(), []);
  const deepLink = useMemo(() => parseLaunchDeepLink(), []);
  const recoveredRoomCode = useMemo(() => getRecoverableRoomCode(), []);
  const launchRoomCode = deepLink.roomCode || recoveredRoomCode;

  const [challengedGhost, setChallengedGhost] = useState<GhostRun | null>(() =>
    deepLink.challengeToken ? decodeChallengeToken(deepLink.challengeToken) : null
  );
  const [challengeDeepLinkResolved, setChallengeDeepLinkResolved] = useState(() => !deepLink.challengeShortId);

  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const defaults = createDefaultProfile(identity);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as PlayerProfile;
        if (parsed.id === identity.id || !identity.isTelegram) {
          return normalizeProfileSnapshot(parsed, defaults, identity, deepLink.trackId || challengedGhost?.trackId);
        }
      }
    } catch {
      // Fallback to fresh profile
    }
    return {
      ...defaults,
      selectedTrack: deepLink.trackId || challengedGhost?.trackId || 'glacier',
    };
  });

  const [phase, setPhase] = useState<GamePhase>('menu');
  const [profileServerResolved, setProfileServerResolved] = useState(false);
  const [racePaused, setRacePaused] = useState(false);
  const [runKey, setRunKey] = useState(1);

  useEffect(() => {
    if (phase !== 'menu') return;
    const syncDailySeed = () => {
      const currentSeed = getTodaySeed();
      setDailySeed((prev) => (prev === currentSeed ? prev : currentSeed));
    };
    syncDailySeed();
    const timer = window.setInterval(syncDailySeed, 30_000);
    return () => window.clearInterval(timer);
  }, [phase]);
  const [activeTab, setActiveTab] = useState<ActiveTab>(launchRoomCode ? 'duel' : 'race');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(() =>
    buildInitialTelemetry(profile.selectedTrack)
  );
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [highlightReplayActive, setHighlightReplayActive] = useState(false);
  const [firstFinishCelebration, setFirstFinishCelebration] = useState(false);
  const [newlyRestoredNodes, setNewlyRestoredNodes] = useState<VillageRestorationNode[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [finishRewardNotice, setFinishRewardNotice] = useState<string | null>(null);
  const [visibleRestoredVillageNodes, setVisibleRestoredVillageNodes] = useState<VillageNodeId[]>(
    () => profile.restoredVillageNodes || []
  );

  // Real-time Online Duel state
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [inQueue, setInQueue] = useState(false);
  const [isOnlineRaceActive, setIsOnlineRaceActive] = useState(false);
  const [liveRaceSeed, setLiveRaceSeed] = useState<string | null>(null);
  const [onlineRecoverySnapshot, setOnlineRecoverySnapshot] = useState<OnlineRaceRecoverySnapshot | null>(null);
  const [roomResults, setRoomResults] = useState<RoomResultEntry[] | null>(null);
  const [onlineFinishError, setOnlineFinishError] = useState<string | null>(null);
  const [incomingWaveEvent, setIncomingWaveEvent] = useState<{ seq: number; fromName: string } | null>(null);
  const [rivalEmote, setRivalEmote] = useState<{ fromName: string; emoji: string } | null>(null);
  const [tutorialStep, setTutorialStep] = useState<TutorialStep | null>(null);

  const onlineRivalsRef = useRef<LiveRivalTelemetry[]>([]);
  const recordedDuelDiaryRunRef = useRef<string | null>(null);
  const tutorialDoneAtRef = useRef<number | null>(null);
  const tutorialBaselineRef = useRef({ iceRutMeters: 0, tricksDone: 0, nitroActivations: 0 });
  const triggerActionRef = useRef<(() => void) | null>(null);
  const triggerWaveRef = useRef<(() => void) | null>(null);
  const latestProfileRef = useRef(profile);
  const lastLocalProgressionFingerprintRef = useRef(profileProgressionFingerprint(profile));
  const profileServerReadyRef = useRef(false);
  const profileSaveTimerRef = useRef<number | null>(null);
  const lastServerProfileJsonRef = useRef<string | null>(null);
  const profileSaveInFlightRef = useRef(false);
  const queuedProfileSaveRef = useRef<PlayerProfile | null>(null);

  const queueServerProfileSave = (snapshot: PlayerProfile, retryCount = 0): void => {
    if (profileSaveInFlightRef.current) {
      queuedProfileSaveRef.current = snapshot;
      return;
    }

    profileSaveInFlightRef.current = true;
    void saveServerProfile(snapshot).then((record) => {
      profileSaveInFlightRef.current = false;
      if (record) lastServerProfileJsonRef.current = JSON.stringify(snapshot);
      const queued = queuedProfileSaveRef.current;
      queuedProfileSaveRef.current = null;
      if (queued) {
        queueServerProfileSave(queued);
        return;
      }
      if (!record && retryCount < 3) {
        window.setTimeout(() => {
          if (JSON.stringify(latestProfileRef.current) === JSON.stringify(snapshot)) {
            queueServerProfileSave(snapshot, retryCount + 1);
          }
        }, 2500 * (retryCount + 1));
      }
    });
  };

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const syncReferralQuest = useCallback(async () => {
    if (!profileServerResolved) return;
    const status = await loadReferralStatus(identity.id);
    if (status === null) return;
    const count = status.count;
    setProfile((prev) => {
      let changed = false;
      const quests = prev.quests.map((quest) => {
        if (quest.type !== 'share') return quest;
        const progress = Math.min(quest.target, count);
        const title = 'Приведи друга по своей ссылке';
        if (quest.progress === progress && quest.title === title) return quest;
        changed = true;
        return { ...quest, progress, title };
      });

      const today = getTodaySeed();
      const remoteSquad = status.referees.slice(0, 50).map((entry, index) => {
        const existing = prev.squad.find((member) => member.id === entry.id);
        return {
          id: entry.id,
          name: entry.name || existing?.name || `Друг упряжки ${index + 1}`,
          handle: entry.handle || existing?.handle || 'друг из Telegram',
          bestTime: entry.bestTime ?? existing?.bestTime ?? null,
          earnedForYou: existing?.earnedForYou ?? 0,
          joinedToday: entry.openedAt > 0 && new Date(entry.openedAt).toISOString().slice(0, 10) === today,
          verified: true,
        };
      });
      while (remoteSquad.length < Math.min(count, 50)) {
        const index = remoteSquad.length;
        remoteSquad.push({
          id: `verified_friend_${index + 1}`,
          name: `Друг упряжки ${index + 1}`,
          handle: 'друг из Telegram',
          bestTime: null,
          earnedForYou: 0,
          joinedToday: false,
          verified: true,
        });
      }
      const squadChanged = JSON.stringify(prev.squad) !== JSON.stringify(remoteSquad);
      if (!changed && !squadChanged) return prev;
      return { ...prev, quests, squad: remoteSquad };
    });
  }, [identity.id, profileServerResolved]);

  useEffect(() => {
    if (!deepLink.refId || deepLink.refId === identity.id) return;
    void reportReferralOpen(identity.id, deepLink.refId, identity.name, identity.handle);
  }, [deepLink.refId, identity.id, identity.name, identity.handle]);

  useEffect(() => {
    const referrerId = challengedGhost?.creatorId;
    if (!referrerId || referrerId === identity.id) return;
    void reportReferralOpen(identity.id, referrerId, identity.name, identity.handle);
  }, [challengedGhost?.creatorId, identity.id, identity.name, identity.handle]);

  useEffect(() => {
    soundEngine.setMuted(profile.muted);
  }, [profile.muted]);

  useEffect(() => {
    if (!profileServerResolved) return;
    let cancelled = false;
    const sync = async () => {
      if (!cancelled) await syncReferralQuest();
    };
    void sync();
    const timer = window.setInterval(sync, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [syncReferralQuest, profileServerResolved]);

  useEffect(() => {
    if (deepLink.challengeToken && !challengedGhost) {
      showToast('Ссылка вызова повреждена — попроси друга отправить её заново');
    }
    // Deep-link token is read once at launch; later clearing the challenge must not re-show this error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    initTelegramApp();

    if (deepLink.challengeShortId) {
      fetchShortChallenge(deepLink.challengeShortId)
        .then((ghost) => {
          if (ghost) {
            setChallengedGhost(ghost);
            if (ghost.trackId) {
              setProfile((prev) => ({ ...prev, selectedTrack: ghost.trackId! }));
            }
            showToast(`Вызов загружен: ${ghost.racerName}`);
          } else {
            showToast('Вызов не найден или ссылка устарела');
          }
        })
        .finally(() => setChallengeDeepLinkResolved(true));
    }
  }, []);

  useEffect(() => {
    if (phase !== 'racing') {
      setRacePaused(false);
    }

    const pauseForBackground = () => {
      if (phase === 'racing' && !isOnlineRaceActive) setRacePaused(true);
      soundEngine.setBackgrounded(true);
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        pauseForBackground();
      } else {
        soundEngine.setBackgrounded(false);
        if (phase === 'racing' && !racePaused) soundEngine.resume();
      }
    };
    const tg = getTelegramWebApp();
    document.addEventListener('visibilitychange', onVisibilityChange);
    tg?.onEvent?.('deactivated', pauseForBackground);
    tg?.onEvent?.('activated', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      tg?.offEvent?.('deactivated', pauseForBackground);
      tg?.offEvent?.('activated', onVisibilityChange);
    };
  }, [phase, racePaused, isOnlineRaceActive]);

  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg) return;
    if (!isTelegramVersionAtLeast(tg, '6.2')) return;
    if (phase === 'racing') {
      tg.enableClosingConfirmation?.();
    } else {
      tg.disableClosingConfirmation?.();
    }
    return () => tg.disableClosingConfirmation?.();
  }, [phase]);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const backButton = tg?.BackButton;
    if (!tg || !backButton || !isTelegramVersionAtLeast(tg, '6.1')) return;

    const handleBack = () => {
      if (phase === 'racing') {
        if (!isOnlineRaceActive) {
          setRacePaused(true);
          soundEngine.suspend();
        }
        return;
      }
      if (phase === 'finished') {
        setIsOnlineRaceActive(false);
        setPhase('menu');
        return;
      }
      if (activeTab !== 'race') {
        soundEngine.playClick();
        hapticSelection();
        setActiveTab('race');
      }
    };

    const shouldShow =
      (phase !== 'menu' || activeTab !== 'race') && !(phase === 'racing' && isOnlineRaceActive);
    if (shouldShow) {
      backButton.onClick?.(handleBack);
      backButton.show?.();
    } else {
      backButton.hide?.();
    }

    return () => {
      backButton.offClick?.(handleBack);
      if (shouldShow) backButton.hide?.();
    };
  }, [phase, activeTab, isOnlineRaceActive]);

  useEffect(() => {
    const initialProfile = profile;
    let cancelled = false;
    let localUpdatedAt = 0;
    try {
      localUpdatedAt = Number(localStorage.getItem(STORAGE_UPDATED_KEY) || 0);
    } catch {
      localUpdatedAt = 0;
    }

    loadServerProfile(identity.id).then((result) => {
      if (cancelled) return;
      if (result.failed) {
        try {
          localStorage.setItem(STORAGE_CLOUD_UNKNOWN_KEY, '1');
        } catch {
          // Ignore storage failures
        }
        profileServerReadyRef.current = true;
        setProfileServerResolved(true);
        return;
      }
      const remote = result.record;
      let cloudWasUnknown = false;
      try {
        cloudWasUnknown = localStorage.getItem(STORAGE_CLOUD_UNKNOWN_KEY) === '1';
      } catch {
        cloudWasUnknown = false;
      }
      const localChangedWhileLoading =
        profileProgressionFingerprint(latestProfileRef.current) !== profileProgressionFingerprint(initialProfile);
      const shouldAdoptRemote =
        remote?.profile &&
        !localChangedWhileLoading &&
        (cloudWasUnknown || localUpdatedAt === 0 || remote.updatedAt >= localUpdatedAt);

      if (shouldAdoptRemote) {
        const defaults = createDefaultProfile(identity);
        const currentProfile = latestProfileRef.current;
        const preferredTrack =
          currentProfile.selectedTrack !== initialProfile.selectedTrack ? currentProfile.selectedTrack : challengedGhost?.trackId;
        const normalizedRemote = normalizeProfileSnapshot(remote.profile, defaults, identity, preferredTrack);
        lastServerProfileJsonRef.current = JSON.stringify(normalizedRemote);
        setProfile(normalizedRemote);
        try {
          localStorage.removeItem(STORAGE_CLOUD_UNKNOWN_KEY);
        } catch {
          // Ignore storage failures
        }
      } else {
        queueServerProfileSave(latestProfileRef.current);
      }
      profileServerReadyRef.current = true;
      setProfileServerResolved(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    latestProfileRef.current = profile;
    const progressionFingerprint = profileProgressionFingerprint(profile);
    const progressionChanged = progressionFingerprint !== lastLocalProgressionFingerprintRef.current;
    lastLocalProgressionFingerprintRef.current = progressionFingerprint;

    let serialized = '';
    try {
      serialized = JSON.stringify(profile);
      const previous = localStorage.getItem(STORAGE_KEY);
      if (previous !== serialized) {
        localStorage.setItem(STORAGE_KEY, serialized);
        if (previous !== null && progressionChanged) {
          localStorage.setItem(STORAGE_UPDATED_KEY, String(Date.now()));
        }
      }
    } catch {
      // Ignore quota errors
    }

    const hasPendingProfileSave = profileSaveInFlightRef.current || queuedProfileSaveRef.current !== null;
    if (
      !profileServerReadyRef.current ||
      !serialized ||
      (serialized === lastServerProfileJsonRef.current && !hasPendingProfileSave)
    ) {
      return;
    }
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
    }
    profileSaveTimerRef.current = window.setTimeout(() => {
      queueServerProfileSave(profile);
    }, 650);

    return () => {
      if (profileSaveTimerRef.current !== null) {
        window.clearTimeout(profileSaveTimerRef.current);
        profileSaveTimerRef.current = null;
      }
    };
  }, [profile]);

  // Connect & subscribe to WebSocket server when on Duel tab, deep-linked room, or racing online
  useEffect(() => {
    const unsubStatus = multiplayerClient.subscribeStatus(setWsStatus);
    const unsubMsg = multiplayerClient.subscribe((msg) => {
      if (msg.type === 'room:state') {
        setInQueue(false);
        if (isOnlineRaceActive && roomState?.status === 'racing' && msg.room.status === 'racing') {
          const departedCount = roomState.players.filter(
            (player) => !msg.room.players.some((nextPlayer) => nextPlayer.id === player.id)
          ).length;
          if (departedCount > 0) {
            showToast(
              departedCount === 1
                ? 'Соперник вышел из дуэли — твой финиш сохранится'
                : 'Соперники вышли из дуэли — твой финиш сохранится'
            );
          }
          const lostCount = roomState.players.filter(
            (player) =>
              player.connected &&
              msg.room.players.some((nextPlayer) => nextPlayer.id === player.id && !nextPlayer.connected)
          ).length;
          const returnedCount = roomState.players.filter(
            (player) =>
              !player.connected &&
              msg.room.players.some((nextPlayer) => nextPlayer.id === player.id && nextPlayer.connected)
          ).length;
          if (lostCount > 0) {
            showToast(lostCount === 1 ? 'У соперника пропала связь — ждём возвращения' : 'У соперников пропала связь — ждём возвращения');
          } else if (returnedCount > 0) {
            showToast(returnedCount === 1 ? 'Соперник вернулся в дуэль' : 'Соперники вернулись в дуэль');
          }
        }
        setRoomState(msg.room);
        setProfile((prev) =>
          prev.selectedTrack === msg.room.trackId ? prev : { ...prev, selectedTrack: msg.room.trackId }
        );
        return;
      }

      if (msg.type === 'queue:waiting') {
        setInQueue(true);
        return;
      }

      if (msg.type === 'race:start') {
        soundEngine.unlock();
        hapticImpact('heavy');
        setInQueue(false);
        setSummary(null);
        setFinishRewardNotice(null);
        setRoomResults(null);
        setOnlineFinishError(null);
        setRacePaused(false);
        onlineRivalsRef.current = [];
        const estimatedServerNow = multiplayerClient.estimateServerNow();
        const synchronizedRaceClock =
          msg.raceStartedAt && estimatedServerNow !== null
            ? Math.min(
                ONLINE_RACE_COUNTDOWN_SECONDS,
                Math.max(0, (estimatedServerNow - msg.raceStartedAt) / 1000)
              )
            : 0;
        setOnlineRecoverySnapshot(
          synchronizedRaceClock > 0.02
            ? {
                z: 0,
                x: 0,
                vx: 0,
                roll: 0,
                speedKmh: 0,
                raceClockSeconds: synchronizedRaceClock,
              }
            : null
        );
        setLiveRaceSeed(msg.raceSeed);
        setIsOnlineRaceActive(true);
        setProfile((prev) => ({ ...prev, selectedTrack: msg.trackId }));
        setTutorialStep(null);
        tutorialDoneAtRef.current = null;
        tutorialBaselineRef.current = { iceRutMeters: 0, tricksDone: 0, nitroActivations: 0 };
        setTelemetry(buildInitialTelemetry(msg.trackId, true));
        setRunKey((k) => k + 1);
        setPhase('racing');
        return;
      }

      if (msg.type === 'race:rivals') {
        onlineRivalsRef.current = msg.rivals;
        return;
      }

      if (msg.type === 'race:incoming_wave') {
        setIncomingWaveEvent((prev) => ({
          seq: (prev?.seq || 0) + 1,
          fromName: msg.fromName,
        }));
        return;
      }

      if (msg.type === 'race:emote') {
        setRivalEmote({ fromName: msg.fromName, emoji: msg.emoji });
        setTimeout(() => {
          setRivalEmote((prev) => (prev?.fromName === msg.fromName ? null : prev));
        }, 2200);
        return;
      }

      if (msg.type === 'room:results') {
        setRoomResults(msg.results);
        return;
      }

      if (msg.type === 'error') {
        setInQueue(false);
        if (msg.message.includes('Финиш не подтверждён')) {
          setOnlineFinishError(msg.message);
        }
        showToast(msg.message);
      }
    });

    if (activeTab === 'duel' || launchRoomCode || roomState || isOnlineRaceActive) {
      multiplayerClient.connect();
    }

    return () => {
      unsubStatus();
      unsubMsg();
    };
  }, [activeTab, launchRoomCode, roomState, isOnlineRaceActive, showToast]);

  // Auto-join room from Telegram startapp=room_CODE, ?room=CODE, or a live room interrupted by reload.
  const autoJoinedRef = useRef(false);
  const resumedOnlineRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (launchRoomCode && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      multiplayerClient.connect();
      multiplayerClient.joinRoom(launchRoomCode, {
        id: profile.id,
        name: profile.name,
        handle: profile.handle,
        skinId: profile.selectedSkin,
      });
    }
  }, [launchRoomCode, profile.id, profile.name, profile.handle, profile.selectedSkin]);

  useEffect(() => {
    if (!roomState || roomState.status !== 'racing' || !roomState.raceSeed || isOnlineRaceActive || phase === 'racing') {
      return;
    }
    const me = roomState.players.find((player) => player.id === profile.id);
    if (!me || me.finishTime !== null) return;
    const resumeKey = `${roomState.code}:${roomState.raceSeed}`;
    if (resumedOnlineRoomRef.current === resumeKey) return;
    resumedOnlineRoomRef.current = resumeKey;

    const raceClockSeconds =
      roomState.raceStartedAt && roomState.serverNow
        ? Math.max(0, (roomState.serverNow - roomState.raceStartedAt) / 1000)
        : 0;
    setOnlineRecoverySnapshot({
      z: me.z ?? 0,
      x: me.x ?? 0,
      vx: me.vx ?? 0,
      roll: me.roll ?? 0,
      speedKmh: me.speedKmh ?? 0,
      raceClockSeconds,
    });
    setSummary(null);
    setFinishRewardNotice(null);
    setRoomResults(null);
    setRacePaused(false);
    onlineRivalsRef.current = [];
    setLiveRaceSeed(roomState.raceSeed);
    setIsOnlineRaceActive(true);
    setProfile((prev) => ({ ...prev, selectedTrack: roomState.trackId }));
    setTutorialStep(null);
    tutorialDoneAtRef.current = null;
    tutorialBaselineRef.current = { iceRutMeters: 0, tricksDone: 0, nitroActivations: 0 };
    setTelemetry(buildInitialTelemetry(roomState.trackId, true));
    setRunKey((key) => key + 1);
    setPhase('racing');
    showToast('Связь восстановлена: продолжаем заезд с последней точки');
  }, [roomState, isOnlineRaceActive, phase, profile.id, showToast]);

  useEffect(() => {
    if (!summary?.isOnlineDuel || !roomResults) return;
    const ownResult = roomResults.find((result) => result.id === profile.id);
    if (ownResult?.finishTime == null) return;
    if (recordedDuelDiaryRunRef.current === summary.recordedGhost.id) return;
    recordedDuelDiaryRunRef.current = summary.recordedGhost.id;

    const officialFinishTime = ownResult.finishTime;
    setProfile((prev) => {
      const existingHistory = prev.raceHistory?.[summary.trackId] ?? [];
      return {
        ...prev,
        raceHistory: {
          ...prev.raceHistory,
          [summary.trackId]: [...existingHistory, officialFinishTime].slice(-8),
        },
      };
    });
  }, [roomResults, summary, profile.id]);

  const challengeTrackSeed =
    challengedGhost && (!challengedGhost.trackId || challengedGhost.trackId === profile.selectedTrack)
      ? challengedGhost.seed
      : null;
  const activeTrackSeed =
    isOnlineRaceActive && liveRaceSeed ? liveRaceSeed : challengeTrackSeed || dailySeed;

  const activeGhosts = useMemo(() => {
    if (isOnlineRaceActive) return [];
    const club = buildClubGhosts(activeTrackSeed, profile.selectedTrack);
    const masterGhost = profile.masterGhosts?.[profile.selectedTrack];
    const list: GhostRun[] = [];
    const hasSpecialGhost = Boolean(
      (challengedGhost && (!challengedGhost.trackId || challengedGhost.trackId === profile.selectedTrack)) ||
        (masterGhost && masterGhost.seed === activeTrackSeed)
    );
    if (challengedGhost && (!challengedGhost.trackId || challengedGhost.trackId === profile.selectedTrack)) {
      list.push(challengedGhost);
    } else if (masterGhost && masterGhost.seed === activeTrackSeed) {
      list.push({ ...masterGhost, racerName: 'Твой рекорд' });
    }
    list.push(...(hasSpecialGhost && club.length >= 4 ? [...club.slice(0, 2), club[club.length - 1]] : club));
    return list.slice(0, 4);
  }, [isOnlineRaceActive, activeTrackSeed, profile.selectedTrack, challengedGhost, profile.masterGhosts]);

  const masterLineGhost = useMemo(() => {
    if (!profile.masterLineEnabled || profile.totalRuns < 3 || isOnlineRaceActive) return null;
    // Synthetic club lines are not collision-validated; only real recorded runs can teach the racing line.
    const recordedGhosts = Array.from(
      new Map(
        [profile.masterGhosts?.[profile.selectedTrack], profile.bestGhosts?.[profile.selectedTrack], ...activeGhosts]
          .filter((ghost): ghost is GhostRun => Boolean(ghost))
          .map((ghost) => [ghost.id, ghost])
      ).values()
    );
    const candidates = recordedGhosts.filter(
      (ghost) =>
        ghost.samples.length > 4 &&
        ghost.isSyntheticClub !== true &&
        ghost.seed === activeTrackSeed &&
        (ghost.trackId || 'glacier') === profile.selectedTrack
    );
    if (candidates.length === 0) return null;
    return candidates.reduce((fastest, ghost) => (ghost.finishTime < fastest.finishTime ? ghost : fastest));
  }, [
    profile.masterLineEnabled,
    profile.totalRuns,
    isOnlineRaceActive,
    activeGhosts,
    activeTrackSeed,
    profile.selectedTrack,
    profile.masterGhosts,
    profile.bestGhosts,
  ]);

  const onlineRoster = useMemo(() => {
    if (!isOnlineRaceActive || !roomState) return [];
    return roomState.players
      .filter((p) => p.id !== profile.id)
      .map((p) => ({ id: p.id, name: p.name, skinId: p.skinId }));
  }, [isOnlineRaceActive, roomState, profile.id]);

  const handleSelectTrack = useCallback((trackId: TrackModeId) => {
    soundEngine.unlock();
    soundEngine.playClick();
    hapticSelection();
    setProfile((prev) => ({ ...prev, selectedTrack: trackId }));
  }, []);

  useEffect(() => {
    if (phase === 'menu') {
      setVisibleRestoredVillageNodes(profile.restoredVillageNodes || []);
    }
  }, [phase, profile.restoredVillageNodes]);

  const handleToggleMasterLine = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playClick();
    hapticSelection();
    setProfile((prev) =>
      prev.totalRuns >= 3 ? { ...prev, masterLineEnabled: !prev.masterLineEnabled } : prev
    );
  }, []);

  const handleStartRace = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playClick();
    hapticImpact('medium');
    setIsOnlineRaceActive(false);
    setLiveRaceSeed(null);
    setRoomResults(null);
    setSummary(null);
    setFinishRewardNotice(null);
    setHighlightReplayActive(false);
    setRacePaused(false);
    setTutorialStep(profile.totalRuns === 0 ? 'steer' : null);
    tutorialDoneAtRef.current = null;
    tutorialBaselineRef.current = { iceRutMeters: 0, tricksDone: 0, nitroActivations: 0 };
    setTelemetry(buildInitialTelemetry(profile.selectedTrack, false));
    setDailySeed(getTodaySeed());
    setVisibleRestoredVillageNodes(profile.restoredVillageNodes || []);
    setRunKey((k) => k + 1);
    setPhase('racing');
  }, [profile.selectedTrack, profile.restoredVillageNodes, profile.totalRuns]);

  const firstAutoStartRef = useRef(false);
  useEffect(() => {
    const firstAutoStartKey = `ice_chute_first_auto_start_${profile.id}`;
    let firstAutoStartSeen = false;
    try {
      firstAutoStartSeen = window.localStorage.getItem(firstAutoStartKey) === '1';
    } catch {
      firstAutoStartSeen = false;
    }
    if (
      firstAutoStartRef.current ||
      firstAutoStartSeen ||
      !profileServerResolved ||
      phase !== 'menu' ||
      profile.totalRuns > 0 ||
      launchRoomCode ||
      (deepLink.challengeShortId && !challengeDeepLinkResolved)
    ) {
      return;
    }
    if (activeTab !== 'race') {
      firstAutoStartRef.current = true;
      return;
    }
    firstAutoStartRef.current = true;
    try {
      window.localStorage.setItem(firstAutoStartKey, '1');
    } catch {
      // Autostart still works if WebView storage is unavailable.
    }
    handleStartRace();
  }, [
    challengeDeepLinkResolved,
    deepLink.challengeShortId,
    launchRoomCode,
    handleStartRace,
    phase,
    activeTab,
    profile.totalRuns,
    profile.id,
    profileServerResolved,
  ]);

  useEffect(() => {
    if (!tutorialStep || phase !== 'racing' || isOnlineRaceActive || telemetry.countdown > 0) return;

    if (tutorialStep === 'done') {
      if (shouldHideCompletedTutorial(tutorialDoneAtRef.current, telemetry.elapsedTime)) {
        setTutorialStep(null);
      }
      return;
    }

    const nextStep = advanceTutorialStep(tutorialStep, telemetry, tutorialBaselineRef.current);
    if (nextStep === tutorialStep) return;
    tutorialBaselineRef.current = {
      iceRutMeters: telemetry.iceRutMeters,
      tricksDone: telemetry.tricksDone,
      nitroActivations: telemetry.nitroActivations,
    };
    if (nextStep === 'done') {
      tutorialDoneAtRef.current = telemetry.elapsedTime;
      soundEngine.playCrystal();
      hapticNotify('success');
    } else {
      soundEngine.playCoin();
      hapticSelection();
    }
    setTutorialStep(nextStep);
  }, [isOnlineRaceActive, phase, telemetry, tutorialStep]);

  useEffect(() => {
    if (phase !== 'finished') setHighlightReplayActive(false);
  }, [phase]);

  useEffect(() => {
    if (!highlightReplayActive || !summary?.highlight) return;
    const durationMs = Math.max(800, (summary.highlight.endTime - summary.highlight.startTime) * 1000 + 500);
    const timeout = window.setTimeout(() => setHighlightReplayActive(false), durationMs);
    return () => window.clearTimeout(timeout);
  }, [highlightReplayActive, summary]);

  const handleAbortRace = useCallback(() => {
    soundEngine.playClick();
    soundEngine.resume();
    setRacePaused(false);
    setFinishRewardNotice(null);
    if (isOnlineRaceActive) {
      multiplayerClient.leaveRoom();
      onlineRivalsRef.current = [];
      setRoomState(null);
      setLiveRaceSeed(null);
      setOnlineRecoverySnapshot(null);
      setIsOnlineRaceActive(false);
      setActiveTab('duel');
    }
    setPhase('menu');
  }, [isOnlineRaceActive]);

  const handleToggleMute = useCallback(() => {
    soundEngine.unlock();
    setProfile((prev) => {
      const nextMuted = !prev.muted;
      soundEngine.setMuted(nextMuted);
      return { ...prev, muted: nextMuted };
    });
  }, []);

  const handleFinishRace = useCallback(
    (runSummary: RunSummary) => {
      setSummary(runSummary);
      setOnlineRecoverySnapshot(null);
      setFinishRewardNotice(null);
      setHighlightReplayActive(false);
      setFirstFinishCelebration(latestProfileRef.current.totalRuns === 0 && !runSummary.isOnlineDuel);
      setRacePaused(false);
      soundEngine.resume();
      setPhase('finished');

      if (runSummary.isOnlineDuel) {
        multiplayerClient.sendFinish(
          runSummary.finishTime,
          runSummary.maxSpeedKmh,
          runSummary.tricksDone
        );
      }

      const newlyRestoredNodes = evaluateVillageRestoration(latestProfileRef.current, runSummary);
      setNewlyRestoredNodes(newlyRestoredNodes);
      const dailyGoalSummary = runSummary.isOnlineDuel
        ? {
            ...runSummary,
            crystalsEarned: 0,
            iceRutMeters: 0,
            tricksDone: 0,
            ghostSlipstreamOvertakes: 0,
          }
        : runSummary;
      const dailyGoalAdvance = advanceDailyGoal(latestProfileRef.current.dailyGoal, dailySeed, dailyGoalSummary);
      const profileRecordedGhost = compactGhostForProfile(runSummary.recordedGhost);

      setProfile((prev) => {
        const updatedQuests = runSummary.isOnlineDuel ? prev.quests : prev.quests.map((q) => {
          if (q.type === 'ice_meters') {
            return { ...q, progress: q.progress + runSummary.iceRutMeters };
          }
          if (q.type === 'tricks') {
            return { ...q, progress: q.progress + runSummary.tricksDone };
          }
          if (q.type === 'overtakes') {
            return { ...q, progress: q.progress + runSummary.ghostSlipstreamOvertakes };
          }
          return q;
        });

        const prevTrackBest = prev.bestTimes?.[runSummary.trackId] ?? null;
        const nextTrackBest =
          !runSummary.isOnlineDuel && (prevTrackBest === null || runSummary.finishTime < prevTrackBest)
            ? runSummary.finishTime
            : prevTrackBest;

        const isGlobalOrGlacierBest =
          !runSummary.isOnlineDuel &&
          runSummary.trackId === 'glacier' &&
          (prev.bestTime === null || runSummary.finishTime < prev.bestTime);
        const prevVerifiedTrackBest = prev.verifiedBestTimes?.[runSummary.trackId] ?? null;
        const nextVerifiedTrackBest =
          !runSummary.isOnlineDuel &&
          (prevVerifiedTrackBest === null || runSummary.finishTime < prevVerifiedTrackBest)
            ? runSummary.finishTime
            : prevVerifiedTrackBest;
        const isVerifiedGlacierBest =
          !runSummary.isOnlineDuel &&
          runSummary.trackId === 'glacier' &&
          (prev.verifiedBestTime === null || runSummary.finishTime < prev.verifiedBestTime);
        const trackHistory = runSummary.isOnlineDuel
          ? (prev.raceHistory?.[runSummary.trackId] ?? [])
          : [
              ...(prev.raceHistory?.[runSummary.trackId] ?? []),
              runSummary.finishTime,
            ].slice(-8);
        const existingBadges = prev.masteryBadges?.[runSummary.trackId] ?? [];
        const earnedNow = evaluateMasteryChallenges(runSummary).filter(
          (badge) => !existingBadges.includes(badge)
        );
        const existingBestGhost = prev.bestGhosts?.[runSummary.trackId];
        const shouldStoreBestGhost =
          !runSummary.isOnlineDuel &&
          (!existingBestGhost || runSummary.finishTime < existingBestGhost.finishTime);
        const bestGhosts = shouldStoreBestGhost
          ? {
              ...(prev.bestGhosts || {}),
              [runSummary.trackId]: profileRecordedGhost,
            }
          : (prev.bestGhosts || {});
        const existingMasterGhost = prev.masterGhosts?.[runSummary.trackId];
        const shouldStoreMasterGhost =
          !runSummary.isOnlineDuel &&
          runSummary.recordedGhost.seed === dailySeed &&
          (!existingMasterGhost ||
            existingMasterGhost.seed !== runSummary.recordedGhost.seed ||
            runSummary.finishTime < existingMasterGhost.finishTime);
        const masterGhosts = shouldStoreMasterGhost
          ? {
              ...(prev.masterGhosts || {}),
              [runSummary.trackId]: profileRecordedGhost,
            }
          : (prev.masterGhosts || {});

        const restoredVillageNodes = [...(prev.restoredVillageNodes || [])];
        newlyRestoredNodes.forEach((node) => {
          if (!restoredVillageNodes.includes(node.id)) restoredVillageNodes.push(node.id);
        });

        const creditableRewards = getCreditableRunRewards(runSummary);

        return {
          ...prev,
          frostBalance:
            prev.frostBalance +
            creditableRewards.frost +
            (dailyGoalAdvance.newlyCompleted ? dailyGoalAdvance.goal.rewardFrost : 0),
          crystalsBalance:
            prev.crystalsBalance +
            creditableRewards.crystals +
            (dailyGoalAdvance.newlyCompleted ? dailyGoalAdvance.goal.rewardCrystals : 0),
          bestTime: isGlobalOrGlacierBest ? runSummary.finishTime : prev.bestTime,
          bestTimes: {
            ...prev.bestTimes,
            [runSummary.trackId]: nextTrackBest,
          },
          verifiedBestTime: isVerifiedGlacierBest ? runSummary.finishTime : prev.verifiedBestTime,
          verifiedBestTimes: {
            ...prev.verifiedBestTimes,
            [runSummary.trackId]: nextVerifiedTrackBest,
          },
          raceHistory: {
            ...prev.raceHistory,
            [runSummary.trackId]: trackHistory,
          },
          masteryBadges: {
            ...prev.masteryBadges,
            [runSummary.trackId]: [...existingBadges, ...earnedNow],
          },
          bestGhosts,
          masterGhosts,
          totalRuns: prev.totalRuns + 1,
          quests: updatedQuests,
          restoredVillageNodes,
          dailyGoal: dailyGoalAdvance.state,
        };
      });

      const successMessages: string[] = [];
      if (dailyGoalAdvance.newlyCompleted) {
        successMessages.push(
          `Цель дня выполнена: +${dailyGoalAdvance.goal.rewardFrost} FROST и +${formatRuCount(dailyGoalAdvance.goal.rewardCrystals, 'кристалл', 'кристалла', 'кристаллов')}`
        );
      }
      if (successMessages.length > 0 || newlyRestoredNodes.length > 0) {
        soundEngine.playCrystal();
        hapticNotify('success');
      }
      if (successMessages.length > 0) {
        setFinishRewardNotice(successMessages.join(' · '));
      }
    },
    [dailySeed, showToast]
  );

  const handleSelectSkin = useCallback((skinId: SledSkinId) => {
    soundEngine.unlock();
    soundEngine.playClick();
    hapticSelection();
    setProfile((prev) => ({ ...prev, selectedSkin: skinId }));
  }, []);

  const handleBuySkin = useCallback(
    (skinId: SledSkinId) => {
      soundEngine.unlock();
      const skin = SLED_SKINS[skinId];
      setProfile((prev) => {
        if (
          prev.unlockedSkins.includes(skinId) ||
          prev.frostBalance < skin.priceFrost ||
          prev.crystalsBalance < (skin.priceCrystals ?? 0)
        ) {
          return prev;
        }
        soundEngine.playCoin();
        hapticNotify('success');
        showToast(`Куплены сани «${skin.name}»`);
        return {
          ...prev,
          frostBalance: prev.frostBalance - skin.priceFrost,
          crystalsBalance: prev.crystalsBalance - (skin.priceCrystals ?? 0),
          unlockedSkins: [...prev.unlockedSkins, skinId],
          selectedSkin: skinId,
        };
      });
    },
    [showToast]
  );

  const handleUpgrade = useCallback(
    (stat: keyof UpgradeLevels) => {
      soundEngine.unlock();
      setProfile((prev) => {
        const curLvl = prev.upgrades[stat];
        const cost = getUpgradeCost(curLvl);
        if (curLvl >= 5 || prev.frostBalance < cost) return prev;
        soundEngine.playCrystal();
        hapticNotify('success');
        showToast(`Улучшено до уровня ${curLvl + 1}`);
        return {
          ...prev,
          frostBalance: prev.frostBalance - cost,
          upgrades: {
            ...prev.upgrades,
            [stat]: curLvl + 1,
          },
        };
      });
    },
    [showToast]
  );

  const handleClaimQuest = useCallback(
    (questId: string) => {
      soundEngine.unlock();
      setProfile((prev) => {
        const target = prev.quests.find((q) => q.id === questId);
        if (!target || target.claimed || target.progress < target.target) return prev;
        soundEngine.playFinish();
        hapticNotify('success');
        showToast(`+${target.rewardFrost} FROST и +${formatRuCount(target.rewardCrystals, 'кристалл', 'кристалла', 'кристаллов')}`);
        return {
          ...prev,
          frostBalance: prev.frostBalance + target.rewardFrost,
          crystalsBalance: prev.crystalsBalance + target.rewardCrystals,
          quests: prev.quests.map((q) => (q.id === questId ? { ...q, claimed: true } : q)),
        };
      });
    },
    [showToast]
  );

  const handleClaimDailyGift = useCallback(() => {
    soundEngine.unlock();
    if (!profileServerResolved) {
      showToast('Профиль ещё синхронизируется — подарок откроется через секунду');
      return;
    }
    setProfile((prev) => {
      const claim = claimDailyGift(prev.dailyGift, dailySeed);
      if (claim.alreadyClaimed) return prev;
      soundEngine.playCrystal();
      hapticNotify('success');
      showToast(
        `Снежный подарок дня ${claim.state.streak}: +${claim.reward.frost} FROST и +${formatRuCount(claim.reward.crystals, 'кристалл', 'кристалла', 'кристаллов')}`
      );
      return {
        ...prev,
        frostBalance: prev.frostBalance + claim.reward.frost,
        crystalsBalance: prev.crystalsBalance + claim.reward.crystals,
        dailyGift: claim.state,
      };
    });
  }, [dailySeed, profileServerResolved, showToast]);

  const handleBuyStarsPack = useCallback(
    (_packId: 'pass' | 'frost_box') => {
      soundEngine.unlock();
      hapticNotify('warning');
      showToast('Покупки Stars отключены до серверного подтверждения оплаты');
    },
    [showToast]
  );

  const handleShareAction = useCallback(() => {
    void syncReferralQuest();
  }, [syncReferralQuest]);

  const handleClearChallenge = useCallback(() => {
    setChallengedGhost(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('challenge');
    url.searchParams.delete('cid');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleCreateRoom = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playClick();
    multiplayerClient.connect();
    multiplayerClient.createRoom(
      {
        id: profile.id,
        name: profile.name,
        handle: profile.handle,
        skinId: profile.selectedSkin,
      },
      profile.selectedTrack
    );
  }, [profile.id, profile.name, profile.handle, profile.selectedSkin, profile.selectedTrack]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      soundEngine.unlock();
      soundEngine.playClick();
      multiplayerClient.connect();
      multiplayerClient.joinRoom(code, {
        id: profile.id,
        name: profile.name,
        handle: profile.handle,
        skinId: profile.selectedSkin,
      });
    },
    [profile.id, profile.name, profile.handle, profile.selectedSkin]
  );

  const handleLeaveRoom = useCallback(() => {
    soundEngine.playClick();
    multiplayerClient.leaveRoom();
    setRoomState(null);
    setIsOnlineRaceActive(false);
    setLiveRaceSeed(null);
    setOnlineRecoverySnapshot(null);
  }, []);

  const handleJoinQueue = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playClick();
    multiplayerClient.connect();
    multiplayerClient.joinQueue(
      {
        id: profile.id,
        name: profile.name,
        handle: profile.handle,
        skinId: profile.selectedSkin,
      },
      profile.selectedTrack
    );
  }, [profile.id, profile.name, profile.handle, profile.selectedSkin, profile.selectedTrack]);

  const handleLeaveQueue = useCallback(() => {
    soundEngine.playClick();
    multiplayerClient.leaveQueue();
    setInQueue(false);
  }, []);

  const handleSetRoomTrack = useCallback((trackId: TrackModeId) => {
    soundEngine.playClick();
    multiplayerClient.setTrack(trackId);
  }, []);

  const handleToggleRoomReady = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playClick();
    hapticSelection();
    const me = roomState?.players.find((p) => p.id === profile.id);
    multiplayerClient.setReady(!me?.ready, profile.selectedSkin);
  }, [roomState, profile.id, profile.selectedSkin]);

  const navTabs: Array<{ id: ActiveTab; label: string; icon: typeof Flag }> = [
    { id: 'race', label: 'Спуск', icon: Flag },
    { id: 'duel', label: 'Дуэль', icon: Swords },
    { id: 'garage', label: 'Гараж', icon: Wrench },
    { id: 'league', label: 'Лига', icon: Trophy },
    { id: 'squad', label: 'Упряжка', icon: Users },
  ];

  const currentTrackBest = profile.bestTimes?.[profile.selectedTrack] ?? null;
  const currentVerifiedTrackBest = profile.verifiedBestTimes?.[profile.selectedTrack] ?? null;
  const summaryTrackHistory = summary ? (profile.raceHistory[summary.trackId] ?? []) : [];
  const summaryOfficialFinishTime = summary?.isOnlineDuel
    ? (roomResults?.find((result) => result.id === profile.id)?.finishTime ?? null)
    : null;
  const summaryLastHistoryTime = summaryTrackHistory[summaryTrackHistory.length - 1];
  const diaryIncludesCurrent = summary
    ? !summary.isOnlineDuel ||
      (summaryOfficialFinishTime !== null &&
        summaryLastHistoryTime !== undefined &&
        Math.abs(summaryLastHistoryTime - summaryOfficialFinishTime) < 0.005)
    : false;

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950 select-none">
      <SledViewport
        phase={phase}
        paused={racePaused}
        runKey={runKey}
        trackSeed={activeTrackSeed}
        trackId={profile.selectedTrack}
        skinId={profile.selectedSkin}
        upgrades={profile.upgrades}
        restoredVillageNodes={visibleRestoredVillageNodes}
        ghosts={activeGhosts}
        masterLineGhost={masterLineGhost}
        isOnlineDuel={isOnlineRaceActive}
        onlineRecoverySnapshot={onlineRecoverySnapshot}
        onlineRoster={onlineRoster}
        onlineRivalsRef={onlineRivalsRef}
        incomingWaveEvent={incomingWaveEvent}
        playerName={profile.name}
        playerHandle={profile.handle}
        playerId={profile.id}
        previousBest={currentVerifiedTrackBest}
        squadCount={profile.squad.length}
        starsPassActive={profile.starsPassActive}
        triggerActionRef={triggerActionRef}
        triggerWaveRef={triggerWaveRef}
        replayHighlight={summary?.highlight ?? null}
        replayActive={highlightReplayActive}
        onSendTelemetry={(data) => multiplayerClient.sendTelemetry(data)}
        onTriggerFrostWave={() => multiplayerClient.sendEvent('frost_wave')}
        onTelemetry={setTelemetry}
        onFinish={handleFinishRace}
      />

      {toast && phase !== 'finished' && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-40 max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-xl border border-sky-400/40 bg-slate-950/92 px-4 py-2 text-center text-xs font-semibold leading-snug text-white shadow-xl">
          {toast}
        </div>
      )}

      {phase === 'menu' && (
        <>
          <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-6 py-3 tg-safe-top bg-slate-950/85 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <span className="hidden min-[380px]:inline font-display text-base sm:text-lg font-extrabold text-white tracking-tight whitespace-nowrap shrink-0">
                Ледяной Желоб
              </span>
              <span className="hidden sm:inline text-xs text-slate-400 truncate">
                {profile.name} · {profile.handle}
              </span>
            </div>

            <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              <div className="flex items-center gap-2.5 text-xs font-mono-num">
                <span className="font-bold text-amber-400 whitespace-nowrap">
                  {profile.frostBalance} FROST
                </span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span
                  className="inline-flex items-center gap-1 font-bold text-sky-300 whitespace-nowrap"
                  aria-label={formatRuCount(profile.crystalsBalance, 'кристалл', 'кристалла', 'кристаллов')}
                >
                  <Gem className="h-3.5 w-3.5" aria-hidden="true" />
                  {profile.crystalsBalance}
                  <span className="hidden min-[420px]:inline">
                    {pluralizeRu(profile.crystalsBalance, 'кристалл', 'кристалла', 'кристаллов')}
                  </span>
                </span>
                {currentTrackBest !== null && (
                  <>
                    <span className="hidden md:inline text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden md:inline text-slate-200 whitespace-nowrap">
                      Рекорд {currentTrackBest.toFixed(2)}с
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={profile.muted ? 'Включить звук' : 'Выключить звук'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-900 border border-white/10 text-slate-200 hover:bg-slate-800 shrink-0"
              >
                {profile.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </header>

          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-[920px] flex flex-col items-center tg-safe-bottom">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="mb-1.5 min-h-[32px] px-3.5 py-1 rounded-t-xl bg-slate-950/90 border border-b-0 border-white/10 text-[11px] font-semibold text-slate-300 hover:text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  Открыть панель
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  Скрыть панель
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="w-full rounded-2xl bg-slate-950/92 border border-white/12 p-3 sm:p-4 shadow-2xl">
                <BottomPanels
                  activeTab={activeTab}
                  profile={profile}
                  dailySeed={dailySeed}
                  challengedGhost={challengedGhost}
                  wsStatus={wsStatus}
                  roomState={roomState}
                  inQueue={inQueue}
                  onStartRace={handleStartRace}
                  onOpenDuelTab={() => {
                    soundEngine.unlock();
                    soundEngine.playClick();
                    hapticSelection();
                    setActiveTab('duel');
                  }}
                  onSelectTrack={handleSelectTrack}
                  onToggleMasterLine={handleToggleMasterLine}
                  onClearChallenge={handleClearChallenge}
                  onSelectSkin={handleSelectSkin}
                  onBuySkin={handleBuySkin}
                  onUpgrade={handleUpgrade}
                  onClaimQuest={handleClaimQuest}
                  onClaimDailyGift={handleClaimDailyGift}
                  onBuyStarsPack={handleBuyStarsPack}
                  onShareAction={handleShareAction}
                  onCreateRoom={handleCreateRoom}
                  onJoinRoom={handleJoinRoom}
                  onLeaveRoom={handleLeaveRoom}
                  onJoinQueue={handleJoinQueue}
                  onLeaveQueue={handleLeaveQueue}
                  onSetRoomTrack={handleSetRoomTrack}
                  onToggleRoomReady={handleToggleRoomReady}
                />

                <nav
                  aria-label="Основные разделы"
                  className="mt-4 pt-3 border-t border-white/10 grid grid-cols-5 gap-1.5"
                >
                  {navTabs.map((t) => {
                    const Icon = t.icon;
                    const active = activeTab === t.id;
                    const unclaimedQuests =
                      t.id === 'league'
                        ? profile.quests.filter((q) => !q.claimed && q.progress >= q.target).length
                        : 0;
                    const roomPlayersCount = t.id === 'duel' && roomState ? roomState.players.length : 0;

                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-label={t.label}
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.playClick();
                          hapticSelection();
                          setActiveTab(t.id);
                        }}
                        className={`min-h-[44px] px-1.5 sm:px-2 py-1.5 rounded-xl flex flex-col min-[420px]:flex-row items-center justify-center gap-0.5 min-[420px]:gap-1.5 text-[11px] sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-sky-400 text-slate-950'
                            : 'bg-slate-900/70 text-slate-300 hover:text-white hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="flex items-center gap-1 text-[9px] leading-none min-[420px]:text-xs sm:text-sm">
                          {t.label}
                          {unclaimedQuests > 0 && (
                            <span
                              className={`font-mono-num text-[10px] font-bold ${
                                active ? 'text-slate-900' : 'text-amber-400'
                              }`}
                            >
                              +{unclaimedQuests}
                            </span>
                          )}
                          {roomPlayersCount > 0 && (
                            <span
                              className={`font-mono-num text-[10px] font-bold ${
                                active ? 'text-slate-900' : 'text-emerald-400'
                              }`}
                            >
                              {roomPlayersCount}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            )}
          </div>
        </>
      )}

      {phase === 'racing' && (
        <RaceHud
          telemetry={telemetry}
          muted={profile.muted}
          paused={racePaused}
          showTutorialHints={profile.totalRuns === 0 && !isOnlineRaceActive}
          tutorialStep={tutorialStep}
          rivalEmote={rivalEmote}
          onlineStatus={isOnlineRaceActive ? wsStatus : null}
          onToggleMute={handleToggleMute}
          onResumeRace={() => {
            soundEngine.unlock();
            soundEngine.resume();
            hapticImpact('medium');
            setRacePaused(false);
          }}
          onPauseRace={() => {
            if (isOnlineRaceActive) return;
            soundEngine.suspend();
            hapticSelection();
            setRacePaused(true);
          }}
          onTriggerAction={() => triggerActionRef.current?.()}
          onTriggerWave={() => triggerWaveRef.current?.()}
          onSendEmote={(emoji) => multiplayerClient.sendEvent('emote', emoji)}
          onAbortRace={handleAbortRace}
        />
      )}

      {phase === 'finished' && summary && highlightReplayActive && summary.highlight && (
        <div className="absolute left-1/2 top-4 z-40 -translate-x-1/2 rounded-2xl bg-slate-950/88 border border-amber-300/35 px-4 py-3 text-center shadow-2xl tg-safe-top">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">{summary.highlight.label}</div>
          <button
            type="button"
            onClick={() => setHighlightReplayActive(false)}
            className="mt-2 min-h-[36px] rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950"
          >
            Вернуться к итогам
          </button>
        </div>
      )}

      {phase === 'finished' && summary && !highlightReplayActive && (
        <PostRunModal
          summary={summary}
          raceHistory={summaryTrackHistory}
          historyIncludesCurrent={diaryIncludesCurrent}
          roomResults={roomResults}
          roomSettled={Boolean(roomResults && roomState?.status !== 'racing')}
          serverWarning={onlineFinishError}
          playerId={profile.id}
          isFirstFinish={firstFinishCelebration}
          newlyRestoredNodes={newlyRestoredNodes}
          rewardNotice={finishRewardNotice}
          onRaceAgain={() => {
            if (summary.isOnlineDuel) {
              setIsOnlineRaceActive(false);
              setPhase('menu');
              setActiveTab('duel');
            } else {
              handleStartRace();
            }
          }}
          onCloseToMenu={() => {
            setIsOnlineRaceActive(false);
            setPhase('menu');
          }}
          onReplayHighlight={summary.highlight ? () => setHighlightReplayActive(true) : undefined}
          onShareSuccess={handleShareAction}
        />
      )}
    </div>
  );
}
