import React, { useState } from 'react';
import {
  Check,
  Copy,
  Flag,
  Gift,
  Home,
  Lock,
  Radio,
  Share2,
  ShieldCheck,
  Star,
  Swords,
  Trophy,
  UserPlus,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  MASTERY_CHALLENGES,
  SLED_SKINS,
  TRACK_CONFIGS,
  VILLAGE_RESTORATION_NODES,
  VILLAGE_RESIDENTS,
  buildDailyLeaderboard,
  getDailyGoal,
  getDailyGiftPreview,
  getDailyGoalStateForDate,
  getUpgradeCost,
} from '../data/gameData';
import {
  ActiveTab,
  GhostRun,
  PlayerProfile,
  SledSkinId,
  TrackModeId,
  UpgradeLevels,
} from '../types/game';
import { RoomStatePayload } from '../types/multiplayer';
import {
  buildChallengeShareUrl,
  buildInviteUrl,
  buildRoomShareUrl,
  buildShortChallengeShareUrl,
  saveShortChallenge,
  shareViaTelegram,
} from '../utils/telegram';

interface BottomPanelsProps {
  activeTab: ActiveTab;
  profile: PlayerProfile;
  dailySeed: string;
  challengedGhost: GhostRun | null;
  wsStatus: 'disconnected' | 'connecting' | 'connected';
  roomState: RoomStatePayload | null;
  inQueue: boolean;
  onStartRace: () => void;
  onOpenDuelTab: () => void;
  onSelectTrack: (trackId: TrackModeId) => void;
  onToggleMasterLine: () => void;
  onClearChallenge: () => void;
  onSelectSkin: (skinId: SledSkinId) => void;
  onBuySkin: (skinId: SledSkinId) => void;
  onUpgrade: (stat: keyof UpgradeLevels) => void;
  onClaimQuest: (questId: string) => void;
  onClaimDailyGift: () => void;
  onBuyStarsPack: (packId: 'pass' | 'frost_box' | 'tickets') => void;
  onShareAction: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onJoinQueue: () => void;
  onLeaveQueue: () => void;
  onSetRoomTrack: (trackId: TrackModeId) => void;
  onToggleRoomReady: () => void;
}

export const BottomPanels: React.FC<BottomPanelsProps> = ({
  activeTab,
  profile,
  dailySeed,
  challengedGhost,
  wsStatus,
  roomState,
  inQueue,
  onStartRace,
  onOpenDuelTab,
  onSelectTrack,
  onToggleMasterLine,
  onClearChallenge,
  onSelectSkin,
  onBuySkin,
  onUpgrade,
  onClaimQuest,
  onClaimDailyGift,
  onBuyStarsPack,
  onShareAction,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onJoinQueue,
  onLeaveQueue,
  onSetRoomTrack,
  onToggleRoomReady,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [leagueSubTab, setLeagueSubTab] = useState<'leaders' | 'quests' | 'village' | 'shop'>('leaders');

  if (activeTab === 'race') {
    const activeTrack = TRACK_CONFIGS[profile.selectedTrack];
    const trackBest = profile.bestTimes?.[profile.selectedTrack] ?? null;
    const dailyGoal = getDailyGoal(dailySeed);
    const dailyGoalState = getDailyGoalStateForDate(profile.dailyGoal, dailySeed);
    const dailyGift = getDailyGiftPreview(profile.dailyGift, dailySeed);
    const masteryBadges = profile.masteryBadges?.[profile.selectedTrack] ?? [];

    return (
      <div className="space-y-3 max-h-[38vh] overflow-y-auto sheet-scroll pr-1">
        {challengedGhost && (
          <div className="rounded-xl bg-orange-500/15 border border-orange-400/35 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-orange-300">
                Призрак друга из чата
              </div>
              <div className="text-sm font-semibold leading-snug text-white">
                {challengedGhost.racerName} · «{TRACK_CONFIGS[challengedGhost.trackId || 'glacier'].name}»
              </div>
              <div className="text-[11px] leading-snug text-orange-100/75 mt-0.5">
                {challengedGhost.finishTime.toFixed(2)}с · обгони линию и забери реванш
              </div>
            </div>
            <button
              type="button"
              onClick={onClearChallenge}
              className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              Сбросить
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-sky-400/12 border border-sky-300/35 px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display text-lg font-extrabold text-white truncate">{activeTrack.name}</div>
            <div className="text-[11px] text-slate-300 truncate">
              {activeTrack.length} м · {activeTrack.difficultyLabel}
              {trackBest !== null ? ` · рекорд ${trackBest.toFixed(2)}с` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onStartRace}
            className="min-h-[54px] px-5 sm:px-6 py-3 rounded-xl bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-slate-950 font-display font-extrabold text-base transition-transform whitespace-nowrap shadow-lg shrink-0"
          >
            {challengedGhost ? (
              <>
                <span className="min-[420px]:hidden">Вызов</span>
                <span className="hidden min-[420px]:inline">Принять вызов</span>
              </>
            ) : (
              'Поехали'
            )}
          </button>
        </div>

        <div className="rounded-2xl bg-amber-400/12 border border-amber-300/35 px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              Заказ 01 · Кампания
            </div>
            <div className="font-display text-base font-extrabold text-white truncate">
              Генератор для маяка
            </div>
            <div className="text-[11px] text-slate-300 truncate">
              3,9 / 5,5 км · мельница, трос, грот
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const url = new URL(location.pathname, location.origin);
              url.searchParams.set('track', 'lanterns');
              url.searchParams.set('run', 'bridge');
              url.searchParams.set('order', 'beacon');
              window.location.assign(url.toString());
            }}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-300 hover:bg-amber-200 active:scale-[0.98] text-slate-950 font-display font-extrabold text-sm transition-transform whitespace-nowrap shadow-lg shrink-0"
          >
            В заказ
          </button>
        </div>

        {/* 5 Alpine Slopes Selector */}
        <div className="flex gap-2 overflow-x-auto pb-1 snap-x sm:grid sm:grid-cols-5 sm:overflow-visible sm:pb-0 sheet-scroll">
          {Object.values(TRACK_CONFIGS).map((t) => {
            const selected = profile.selectedTrack === t.id;
            const rec = profile.bestTimes?.[t.id];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTrack(t.id)}
                className={`min-w-[132px] sm:min-w-0 snap-start shrink-0 text-left rounded-xl p-2.5 border transition-colors ${
                  selected
                    ? 'bg-sky-400/15 border-sky-400 text-white'
                    : 'bg-slate-900/80 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-bold truncate">{t.name}</div>
                <div className="text-[11px] text-amber-400 font-mono-num mt-0.5 truncate">
                  ×{t.frostMultiplier.toFixed(2)} FROST
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num mt-0.5 truncate">
                  {rec !== null && rec !== undefined ? `${rec.toFixed(2)}с` : `${t.length} м`}
                </div>
              </button>
            );
          })}
        </div>

        <div className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 ${
          dailyGift.claimed
            ? 'bg-emerald-500/10 border-emerald-400/25'
            : 'bg-amber-400/12 border-amber-300/35'
        }`}>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5" />
              Снежный подарок · день {dailyGift.streak}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {dailyGift.reward.frost} FROST + {dailyGift.reward.crystals} кристалл · серия растёт каждый день
            </div>
          </div>
          <button
            type="button"
            disabled={dailyGift.claimed}
            onClick={onClaimDailyGift}
            className={`min-h-[40px] px-3.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              dailyGift.claimed
                ? 'bg-slate-800 text-emerald-300'
                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            {dailyGift.claimed ? 'Забрано' : 'Забрать'}
          </button>
        </div>

        <div className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 ${
          dailyGoalState.completed
            ? 'bg-emerald-500/12 border-emerald-400/35'
            : 'bg-slate-900/85 border-amber-400/25'
        }`}>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5" />
              Цель дня · общая для всех по UTC
            </div>
            <div className="text-sm font-semibold text-white mt-0.5 truncate">{dailyGoal.title}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Награда: {dailyGoal.rewardFrost} FROST + {dailyGoal.rewardCrystals} кристалл
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className={`font-mono-num text-lg font-bold ${dailyGoalState.completed ? 'text-emerald-300' : 'text-white'}`}>
              {dailyGoalState.completed
                ? 'Готово'
                : `${Math.floor(dailyGoalState.progress)}/${dailyGoal.target}${dailyGoal.usesMeters ? ' м' : ''}`}
            </div>
            <div className="text-[11px] text-slate-400">сегодня</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMasterLine}
          disabled={profile.totalRuns < 3}
          aria-pressed={profile.masterLineEnabled}
          className={`w-full min-h-[46px] rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
            profile.masterLineEnabled
              ? 'bg-cyan-400/14 border-cyan-300/45 text-white'
              : profile.totalRuns >= 3
                ? 'bg-slate-900/80 border-white/10 text-slate-200 hover:border-cyan-300/30'
                : 'bg-slate-900/55 border-white/8 text-slate-500 cursor-not-allowed'
          }`}
        >
          <span className="min-w-0">
            <span className="block text-xs font-bold">Мастер-линия</span>
            <span className="block text-[11px] text-slate-400 truncate">
              {profile.totalRuns >= 3
                ? 'Полупрозрачная линия лучшего записанного заезда'
                : `Откроется после 3 заездов (${Math.min(profile.totalRuns, 3)}/3)`}
            </span>
          </span>
          <span
            className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
              profile.masterLineEnabled ? 'bg-cyan-400/80 border-cyan-200/70' : 'bg-slate-800 border-white/12'
            }`}
            aria-hidden="true"
          >
            <span
              className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white transition-transform ${
                profile.masterLineEnabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
              }`}
            />
          </span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              {activeTrack.name}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-300">
              {activeTrack.subtitle}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{activeTrack.length} м</span>
              <span aria-hidden="true">·</span>
              <span>{activeTrack.difficultyLabel}</span>
              {trackBest !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-300 font-mono-num">Рекорд {trackBest.toFixed(2)}с</span>
                </>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {MASTERY_CHALLENGES.map((challenge) => {
                const earned = masteryBadges.includes(challenge.id);
                return (
                  <span
                    key={challenge.id}
                    title={challenge.description}
                    className={`rounded-full border px-2 py-1 text-[10px] font-semibold ${
                      earned
                        ? 'bg-emerald-400/12 border-emerald-300/35 text-emerald-300'
                        : 'bg-slate-900/60 border-white/8 text-slate-500'
                    }`}
                  >
                    {challenge.title}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenDuelTab}
              className="min-h-[52px] px-4 py-3 rounded-xl bg-slate-900 border border-sky-400/35 hover:bg-slate-800 text-sky-300 font-display font-bold text-sm flex items-center gap-2 whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              С другом
            </button>

          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'duel') {
    if (roomState) {
      const me = roomState.players.find((p) => p.id === profile.id);
      const isHost = roomState.hostId === profile.id;
      const roomShareUrl = buildRoomShareUrl(roomState.code);
      const allReady = roomState.players.length >= 2 && roomState.players.every((p) => p.ready);

      const handleCopyRoomLink = () => {
        navigator.clipboard?.writeText(roomShareUrl);
        setCopiedRoom(true);
        setTimeout(() => setCopiedRoom(false), 1800);
      };

      const handleInviteToRoom = () => {
        onShareAction();
        shareViaTelegram(
          roomShareUrl,
          `Залетай ко мне в живую 3D-дуэль в «Ледяной Желоб»! Код комнаты: ${roomState.code}. Погонимся в реальном времени!`
        );
      };

      return (
        <div className="space-y-4 max-h-[54vh] overflow-y-auto sheet-scroll pr-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-sky-400 flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5" />
                Онлайн-комната · до 4 игроков
              </div>
              <div className="font-mono-num text-2xl font-extrabold text-white tracking-wider mt-0.5">
                {roomState.code}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyRoomLink}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedRoom ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRoom ? 'Скопировано' : 'Ссылка'}
              </button>

              <button
                type="button"
                onClick={handleInviteToRoom}
                className="min-h-[40px] px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                Позвать в TG
              </button>

              <button
                type="button"
                onClick={onLeaveRoom}
                className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
              >
                Выйти
              </button>
            </div>
          </div>

          {/* Track picker (host controls, guest sees current track) */}
          <div className="flex gap-2 overflow-x-auto pb-1 snap-x sm:grid sm:grid-cols-5 sm:overflow-visible sm:pb-0 sheet-scroll">
            {Object.values(TRACK_CONFIGS).map((t) => {
              const selected = roomState.trackId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onSetRoomTrack(t.id)}
                  className={`min-w-[128px] sm:min-w-0 snap-start shrink-0 text-left rounded-xl p-2.5 border transition-colors ${
                    selected
                      ? 'bg-sky-400/15 border-sky-400 text-white'
                      : 'bg-slate-900/75 border-white/10 text-slate-400'
                  } ${isHost ? 'hover:border-white/25' : 'cursor-default'}`}
                >
                  <div className="text-xs font-bold truncate">{t.name}</div>
                  <div className="text-[11px] font-mono-num text-amber-400 mt-0.5">
                    дружеский заезд
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Room Players */}
          <div className="divide-y divide-white/10 rounded-xl bg-slate-900/90 border border-white/10 overflow-hidden">
            {roomState.players.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {p.name} {p.id === profile.id ? '(Вы)' : ''}
                    {p.isHost ? ' · Хост' : ''}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {p.handle} · {SLED_SKINS[p.skinId].name}
                  </div>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
                    p.ready
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {p.ready ? 'Готов' : 'Ожидает'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-300">
              {roomState.players.length < 2
                ? 'Отправь ссылку другу или дай код комнаты — старт откроется, когда зайдут минимум 2 игрока.'
                : allReady
                  ? 'Все готовы — запускаем синхронный старт!'
                  : 'Нажми «Готов к спуску». Дуэль дружеская: решает мастерство, без рейтинга и валюты.'}
            </p>

            <button
              type="button"
              onClick={onToggleRoomReady}
              className={`min-h-[48px] px-7 py-2.5 rounded-xl font-display font-extrabold text-sm whitespace-nowrap shrink-0 transition-colors ${
                me?.ready
                  ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                  : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
              }`}
            >
              {me?.ready ? 'Готов (отменить)' : 'Готов к спуску'}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4 max-h-[54vh] overflow-y-auto sheet-scroll pr-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Swords className="w-4 h-4 text-sky-400" />
              Живая онлайн-дуэль с другом
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Реальный совместный заезд по WebSocket: обгоны и ледяные волны, без рейтинга и валюты.
            </p>
          </div>

          <span className="text-[11px] font-mono-num text-slate-400">
            {wsStatus === 'connected'
              ? 'Сервер подключён'
              : wsStatus === 'connecting'
                ? 'Подключение...'
                : 'Офлайн'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Create Room or Matchmake */}
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2.5">
            <div className="text-sm font-bold text-white">Создать дуэль или найти соперника</div>
            <p className="text-xs text-slate-400">
              Создай приватную комнату для друга из Telegram или встань в общую очередь.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onCreateRoom}
                className="min-h-[44px] flex-1 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs whitespace-nowrap"
              >
                Создать комнату
              </button>

              {inQueue ? (
                <button
                  type="button"
                  onClick={onLeaveQueue}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Radio className="w-3.5 h-3.5" />
                  Поиск... (Отмена)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onJoinQueue}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs whitespace-nowrap"
                >
                  Быстрый поиск
                </button>
              )}
            </div>
          </div>

          {/* Join by Code */}
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2.5">
            <div className="text-sm font-bold text-white">Войти по коду друга</div>
            <p className="text-xs text-slate-400">
              Введи 5-значный код комнаты или открой приглашение прямо в Telegram.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Код (напр. ICE42)"
                className="min-h-[44px] flex-1 min-w-0 rounded-xl bg-slate-950 border border-white/15 px-3 text-sm font-mono-num text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                disabled={joinCodeInput.trim().length < 4}
                onClick={() => onJoinRoom(joinCodeInput)}
                className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-display font-bold text-xs whitespace-nowrap shrink-0"
              >
                Войти
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'garage') {
    const upgradeRows: Array<{
      key: keyof UpgradeLevels;
      title: string;
      desc: string;
    }> = [
      { key: 'runners', title: 'Стальные полозья', desc: 'Макс. скорость на ледяной колее' },
      { key: 'edges', title: 'Канты карвинга', desc: 'Точность входа в крутые виражи' },
      { key: 'booster', title: 'Термо-бустер', desc: 'Длительность и мощь нитро' },
    ];

    return (
      <div className="space-y-5 max-h-[54vh] overflow-y-auto sheet-scroll pr-1">
        {/* Upgrades */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-sky-400" />
              Тюнинг саней
            </h3>
            <span className="text-xs font-mono-num text-amber-400 font-semibold">
              {profile.frostBalance} FROST
            </span>
          </div>
          <p className="text-xs text-slate-400 mb-2.5">
            В онлайн-дуэлях тюнинг нормализуется: решают линия, трюки и слипстрим, а не кошелёк.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {upgradeRows.map((u) => {
              const lvl = profile.upgrades[u.key];
              const isMax = lvl >= 5;
              const cost = getUpgradeCost(lvl);
              const canAfford = profile.frostBalance >= cost;

              return (
                <div
                  key={u.key}
                  className="rounded-xl bg-slate-900/90 border border-white/10 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{u.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{u.desc}</div>
                    <div className="mt-2 flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 w-4 rounded-sm ${
                            step <= lvl ? 'bg-sky-400' : 'bg-slate-700'
                          }`}
                        />
                      ))}
                      <span className="ml-1.5 text-[11px] font-mono-num text-slate-300">
                        Ур. {lvl}/5
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isMax || !canAfford}
                    onClick={() => onUpgrade(u.key)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold font-mono-num whitespace-nowrap shrink-0 transition-colors ${
                      isMax
                        ? 'bg-slate-800 text-slate-500'
                        : canAfford
                          ? 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isMax ? 'МАКС' : `${cost} F`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3D Skins */}
        <div>
          <h3 className="font-display text-lg font-bold text-white mb-2.5">
            Модели саней (предпросмотр в 3D)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {Object.values(SLED_SKINS).map((skin) => {
              const unlocked = profile.unlockedSkins.includes(skin.id);
              const selected = profile.selectedSkin === skin.id;
              const canBuy = profile.frostBalance >= skin.priceFrost;

              return (
                <div
                  key={skin.id}
                  className={`rounded-xl p-3 border flex flex-col justify-between gap-2.5 ${
                    selected
                      ? 'bg-sky-950/60 border-sky-400'
                      : 'bg-slate-900/90 border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white truncate">{skin.name}</span>
                      <span
                        className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/20"
                        style={{ backgroundColor: `#${skin.hullColor.toString(16).padStart(6, '0')}` }}
                      />
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{skin.subtitle}</p>
                    <p className="text-[11px] italic leading-snug text-slate-300 mt-1.5">{skin.personality}</p>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
                      <span
                        className="h-2.5 w-2.5 rounded-full shadow-sm"
                        style={{ backgroundColor: `#${skin.trailColor.toString(16).padStart(6, '0')}` }}
                      />
                      {skin.trailLabel}
                    </div>
                    <p className="text-xs font-semibold text-sky-300 mt-1.5">{skin.bonusLabel}</p>
                  </div>

                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => onSelectSkin(skin.id)}
                      className={`min-h-[38px] w-full rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                        selected
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-slate-800 text-white hover:bg-slate-700'
                      }`}
                    >
                      {selected ? 'Выбраны' : 'Надеть'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canBuy}
                      onClick={() => onBuySkin(skin.id)}
                      className={`min-h-[38px] w-full rounded-lg text-xs font-bold font-mono-num flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        canBuy
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {skin.priceFrost} FROST
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'league') {
    const leaderboard = buildDailyLeaderboard(profile);
    const starsShopEnabled = import.meta.env.VITE_ENABLE_STARS_SHOP === 'true';

    return (
      <div className="space-y-4 max-h-[54vh] overflow-y-auto sheet-scroll pr-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              Лига дня · клуб тренировочных призраков
            </h3>
            <p className="text-xs text-slate-400">
              Честная разминка против записанных линий, без вымышленных игроков и призов
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-white/10">
            <button
              type="button"
              onClick={() => setLeagueSubTab('leaders')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                leagueSubTab === 'leaders' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Таблица
            </button>
            <button
              type="button"
              onClick={() => setLeagueSubTab('quests')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                leagueSubTab === 'quests' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Контракты
            </button>
            <button
              type="button"
              onClick={() => setLeagueSubTab('village')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                leagueSubTab === 'village' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Деревня
            </button>
            {starsShopEnabled && (
              <button
                type="button"
                onClick={() => setLeagueSubTab('shop')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                  leagueSubTab === 'shop' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Stars Магазин
              </button>
            )}
          </div>
        </div>

        {leagueSubTab === 'leaders' && (
          <div className="divide-y divide-white/10 rounded-xl bg-slate-900/90 border border-white/10 overflow-hidden">
            {leaderboard.map((entry, idx) => (
              <div
                key={entry.id}
                className={`flex items-center justify-between gap-3 px-4 py-2.5 ${
                  entry.isPlayer ? 'bg-sky-500/15' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-mono-num text-sm font-bold w-6 text-center ${
                      idx === 0
                        ? 'text-amber-400'
                        : idx === 1
                          ? 'text-slate-200'
                          : idx === 2
                            ? 'text-orange-400'
                            : 'text-slate-500'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {entry.name} {entry.isPlayer ? '(Вы)' : ''}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {entry.handle} · {SLED_SKINS[entry.skinId].name}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono-num text-sm font-bold text-white">
                    {entry.bestTime.toFixed(2)}с
                  </div>
                  {entry.prizeHint && (
                    <div className="text-[11px] font-mono-num text-amber-400">{entry.prizeHint}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {leagueSubTab === 'quests' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {profile.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
              const ready = q.progress >= q.target && !q.claimed;

              return (
                <div
                  key={q.id}
                  className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">{q.title}</div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 font-mono-num">
                      <span>
                        {Math.min(q.progress, q.target)} / {q.target}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400">+{q.rewardFrost} FROST</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-400">+{q.rewardCrystals} крист.</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full bg-sky-400" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => onClaimQuest(q.id)}
                    className={`min-h-[40px] px-3.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
                      q.claimed
                        ? 'bg-slate-800 text-slate-500'
                        : ready
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {q.claimed ? 'Забрано' : ready ? 'Забрать' : `${pct}%`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {leagueSubTab === 'village' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <Home className="w-4 h-4 text-emerald-300" />
                    Восстановление деревни
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    Узлы открываются заездами и мастерством, не деньгами. Каждый добавляет тёплую деталь к финишу.
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num text-xl font-bold text-emerald-300">
                    {(profile.restoredVillageNodes || []).length}/{VILLAGE_RESTORATION_NODES.length}
                  </div>
                  <div className="text-[11px] text-slate-400">узлов</div>
                </div>
              </div>
              <div className="mt-3 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400"
                  style={{
                    width: `${Math.round(((profile.restoredVillageNodes || []).length / VILLAGE_RESTORATION_NODES.length) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {VILLAGE_RESIDENTS.map((resident) => {
                const unlockedNodes = resident.nodes.filter((nodeId) =>
                  (profile.restoredVillageNodes || []).includes(nodeId)
                );
                const nextNode = VILLAGE_RESTORATION_NODES.find(
                  (node) => resident.nodes.includes(node.id) && !(profile.restoredVillageNodes || []).includes(node.id)
                );
                return (
                  <div key={resident.id} className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black text-slate-950 shadow-lg"
                        style={{ backgroundColor: resident.color }}
                      >
                        {resident.name[0]}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">{resident.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">{resident.role}</div>
                          </div>
                          <div className="font-mono-num text-xs font-bold text-emerald-300 shrink-0">
                            {unlockedNodes.length}/{resident.nodes.length}
                          </div>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-300">«{resident.request}»</p>
                        {nextNode && (
                          <div className="mt-2 rounded-lg bg-white/5 px-2.5 py-2 text-[11px] leading-snug text-slate-400">
                            Следующая просьба: <span className="font-semibold text-slate-200">{nextNode.title}</span> — {nextNode.unlockHint}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {VILLAGE_RESTORATION_NODES.map((node) => {
                const unlocked = (profile.restoredVillageNodes || []).includes(node.id);
                return (
                  <div
                    key={node.id}
                    className={`rounded-xl border p-3.5 ${
                      unlocked
                        ? 'bg-emerald-500/12 border-emerald-400/35'
                        : 'bg-slate-900/90 border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white flex items-center gap-2">
                          {unlocked ? (
                            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                          ) : (
                            <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          {node.title}
                        </div>
                        <p className="text-xs text-slate-300 mt-1">{node.description}</p>
                      </div>
                    </div>
                    <div className={`text-[11px] mt-2 ${unlocked ? 'text-emerald-300' : 'text-slate-400'}`}>
                      {unlocked ? 'Видно у финиша в следующем спуске' : node.unlockHint}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {starsShopEnabled && leagueSubTab === 'shop' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-slate-900/90 border border-amber-400/30 p-3.5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Star className="w-4 h-4 text-amber-400" />
                  Сезонный Stars Pass
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  ×1.5 к доходу FROST после подключения серверной оплаты. Сейчас бонус не начисляется.
                </p>
              </div>
              <button
                type="button"
                disabled
                onClick={() => onBuyStarsPack('pass')}
                className="min-h-[40px] w-full rounded-lg text-xs font-bold whitespace-nowrap bg-slate-800 text-slate-400"
              >
                Скоро · 99 ★
              </button>
            </div>

            <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Gift className="w-4 h-4 text-sky-400" />
                  Сундук Спринтера
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Платёжный контур Stars ещё не подключён, поэтому бесплатное начисление отключено.
                </p>
              </div>
              <button
                type="button"
                disabled
                onClick={() => onBuyStarsPack('frost_box')}
                className="min-h-[40px] w-full rounded-lg bg-slate-800 text-slate-400 text-xs font-bold whitespace-nowrap"
              >
                Скоро · 49 ★
              </button>
            </div>

            <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Zap className="w-4 h-4 text-sky-400" />
                  Пакет 10 Турнирных Билетов
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Дополнительные попытки появятся после серверного подтверждения оплаты Stars.
                </p>
              </div>
              <button
                type="button"
                disabled
                onClick={() => onBuyStarsPack('tickets')}
                className="min-h-[40px] w-full rounded-lg bg-slate-800 text-slate-400 text-xs font-bold whitespace-nowrap"
              >
                Скоро · 25 ★
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // activeTab === 'squad'
  const inviteUrl = buildInviteUrl(profile.id);
  const challengeGhost =
    profile.bestGhosts?.[profile.selectedTrack] ?? profile.masterGhosts?.[profile.selectedTrack];

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(inviteUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleInviteTelegram = async () => {
    onShareAction();
    const text = profile.bestTime
      ? `Я пролетел «Ледяной Желоб» за ${profile.bestTime.toFixed(2)}с! Присоединяйся к моей упряжке в Telegram и попробуй побить моего призрака.`
      : `Залетай в 3D-спуск на санях прямо в Telegram! Соревнуемся на живой ледяной колее и делимся призраками.`;
    if (!challengeGhost) {
      shareViaTelegram(inviteUrl, text);
      return;
    }
    const attributedGhost = { ...challengeGhost, creatorId: profile.id };
    const shortId = await saveShortChallenge(attributedGhost);
    shareViaTelegram(shortId ? buildShortChallengeShareUrl(shortId) : buildChallengeShareUrl(attributedGhost), text);
  };

  return (
    <div className="space-y-4 max-h-[54vh] overflow-y-auto sheet-scroll pr-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-sky-400" />
            Упряжка и реферальный буст
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Ссылка приглашения уже реальная. FROST-бонус будет начисляться только после серверного подтверждения друга.
          </p>
        </div>

        <div className="text-left sm:text-right shrink-0">
          <div className="text-xs text-slate-400">Проверенных друзей</div>
          <div className="font-mono-num text-xl font-bold text-amber-400">
            {profile.squad.length}
          </div>
        </div>
      </div>

      {/* Viral Action Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleInviteTelegram}
          className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Share2 className="w-4 h-4" />
          Пригласить или вызвать в Telegram
        </button>

        <button
          type="button"
          onClick={handleCopyInvite}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          {copiedInvite ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          {copiedInvite ? 'Скопировано' : 'Ссылка'}
        </button>
      </div>

      {/* Squad Roster */}
      <div className="divide-y divide-white/10 rounded-xl bg-slate-900/90 border border-white/10 overflow-hidden">
        {profile.squad.length === 0 && (
          <div className="px-4 py-4 text-sm text-slate-400">
            Пока нет подтверждённых друзей. Отправьте ссылку — без фейковых бонусов и ботов.
          </div>
        )}
        {profile.squad.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                {m.name}
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              </div>
              <div className="text-xs text-slate-400">
                {m.handle} · {m.bestTime ? `Рекорд ${m.bestTime.toFixed(2)}с` : 'Готовится к спуску'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono-num text-xs font-bold text-amber-400">
                +{m.earnedForYou} FROST
              </div>
              <div className="text-[11px] text-slate-400">ваш кэшбэк</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
