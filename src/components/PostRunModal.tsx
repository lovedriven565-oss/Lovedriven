import React, { useState } from 'react';
import { Check, Copy, Lightbulb, Play, RotateCcw, Share2, Swords, Trophy } from 'lucide-react';
import {
  MASTERY_CHALLENGES,
  TRACK_CONFIGS,
  evaluateMasteryChallenges,
  getVillageResidentForNode,
  type VillageRestorationNode,
} from '../data/gameData';
import { RunSummary } from '../types/game';
import { RoomResultEntry } from '../types/multiplayer';
import {
  buildChallengeShareUrl,
  buildShortChallengeShareUrl,
  canShareToStory,
  saveShortChallenge,
  shareResultToStory,
  shareViaTelegram,
} from '../utils/telegram';
import { formatRuCount } from '../utils/format';

function getCoachTips(summary: RunSummary): string[] {
  const tips: string[] = [];
  const trackLength = TRACK_CONFIGS[summary.trackId].length;
  const rutRatio = summary.iceRutMeters / Math.max(1, trackLength);

  if (summary.crashCount >= 2) {
    tips.push('Удары стоят больше времени, чем спокойный вход. Перед валуном смещайся заранее минимум на два метра в сторону, а не в последний момент.');
  } else if (summary.crashCount === 1) {
    tips.push('Один удар уже можно убрать: после встречной глыбы или валуна отпусти резкий поворот и сначала выровняй сани.');
  }

  if (rutRatio < 0.055) {
    tips.push('Голубая колея даёт и разгон, и нитро. В каньоне входи в неё раньше, даже если ради этого придётся пропустить монету сбоку.');
  } else if (summary.tricksDone === 0) {
    tips.push('На прямом трамплине жми трюк один раз и смотри в точку приземления; чистое одиночное сальто быстрее, чем пропущенный разгон.');
  } else if (summary.peakCombo < 3) {
    tips.push('Комбо растёт от связки на одной прямой: колея, ворота, затем объезд впритирку. Не разрывай серию резким поиском монет.');
  } else if (summary.nearMissCount >= 4) {
    tips.push('Риск уже работает на тебя. Следующий шаг — не добавлять ещё больше риска, а держать ту же линию стабильнее от заезда к заезду.');
  }

  if (tips.length === 0) {
    tips.push(
      summary.isOnlineDuel
        ? 'В дуэли решает стабильность: вспомни один поворот, где тебя качнуло наружу, и в реванше входи внутрь раньше.'
        : 'Линия уже хорошая. Сравни себя с призраком и найди один поворот, где он входит внутрь раньше тебя.'
    );
  }
  return tips.slice(0, 2);
}

interface PostRunModalProps {
  summary: RunSummary;
  raceHistory: number[];
  historyIncludesCurrent: boolean;
  roomResults: RoomResultEntry[] | null;
  roomSettled: boolean;
  serverWarning?: string | null;
  playerId: string;
  isFirstFinish: boolean;
  newlyRestoredNodes?: VillageRestorationNode[];
  rewardNotice?: string | null;
  onRaceAgain: () => void;
  onCloseToMenu: () => void;
  onReplayHighlight?: () => void;
  onShareSuccess: () => void;
}

export const PostRunModal: React.FC<PostRunModalProps> = ({
  summary,
  raceHistory,
  historyIncludesCurrent,
  roomResults,
  roomSettled,
  serverWarning = null,
  playerId,
  isFirstFinish,
  newlyRestoredNodes = [],
  rewardNotice = null,
  onRaceAgain,
  onCloseToMenu,
  onReplayHighlight,
  onShareSuccess,
}) => {
  const [copied, setCopied] = useState(false);
  const trackName = TRACK_CONFIGS[summary.trackId].name;
  const ownRoomResult = summary.isOnlineDuel ? roomResults?.find((r) => r.id === playerId) : null;
  const awaitingRoomFinish = summary.isOnlineDuel && !roomSettled;
  const serverFinishTime = ownRoomResult?.finishTime ?? null;
  const displayFinishTime = serverFinishTime ?? summary.finishTime;
  const serverAdjusted = serverFinishTime !== null && Math.abs(serverFinishTime - summary.finishTime) > 0.005;
  const coachTips = getCoachTips(summary);
  const completedMastery = evaluateMasteryChallenges(summary);
  const history =
    raceHistory.length > 0 ? raceHistory.slice(-8) : historyIncludesCurrent ? [summary.finishTime] : [];
  const fastestHistory = history.length > 0 ? Math.min(...history) : summary.finishTime;
  const slowestHistory = history.length > 0 ? Math.max(...history) : summary.finishTime;
  const historyRange = Math.max(0.01, slowestHistory - fastestHistory);
  const previousRunTime = historyIncludesCurrent && history.length > 1 ? history[history.length - 2] : null;
  const progressDelta = previousRunTime === null ? null : previousRunTime - displayFinishTime;
  const wisdomLines = [
    'Быстрее — не всегда раньше. Ровная линия — тоже скорость.',
    'Сначала спокойные руки, потом смелая линия.',
    'Хороший спуск не спорит с горой — он слушает её.',
    'Один чистый поворот тянет за собой следующий.',
  ];
  const wisdomLine = wisdomLines[Math.abs(Math.floor(summary.finishTime * 10)) % wisdomLines.length];

  const attributedGhost = { ...summary.recordedGhost, creatorId: playerId };
  const fallbackChallengeUrl = buildChallengeShareUrl(attributedGhost);
  const shareText = `Я пролетел «${trackName}» за ${summary.finishTime.toFixed(2)}с (${summary.maxSpeedKmh} км/ч)! Переходи по ссылке и попробуй обогнать моего призрака в Telegram.`;

  const resolveBestChallengeUrl = async () => {
    const shortId = await saveShortChallenge(attributedGhost);
    if (shortId) {
      return buildShortChallengeShareUrl(shortId);
    }
    return fallbackChallengeUrl;
  };

  const handleShareTelegram = async () => {
    onShareSuccess();
    const url = await resolveBestChallengeUrl();
    shareViaTelegram(url, shareText);
  };

  const handleShareStory = async () => {
    onShareSuccess();
    const url = await resolveBestChallengeUrl();
    shareResultToStory({
      trackName,
      finishTime: displayFinishTime,
      challengeUrl: url,
    });
  };

  const handleCopyLink = async () => {
    onShareSuccess();
    const url = await resolveBestChallengeUrl();
    navigator.clipboard?.writeText(`${shareText}\n${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="tg-safe-bottom absolute inset-0 z-30 flex items-end justify-center bg-slate-950/75 p-4 sm:items-center">
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b1528] shadow-2xl">
        <div className="sheet-scroll min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-sky-400 flex items-center gap-1.5">
              {summary.isOnlineDuel && <Swords className="w-3.5 h-3.5" />}
              {trackName} · {summary.isOnlineDuel ? 'Дружеский финиш' : summary.isNewBest ? 'Новый рекорд' : 'Финиш'}
            </div>
            <div className="font-mono-num text-4xl font-extrabold text-white mt-1">
              {displayFinishTime.toFixed(2)}с
            </div>
            {serverAdjusted && <div className="text-[11px] text-slate-400 mt-0.5">зачётное время сервера</div>}
          </div>

          <div className="text-right">
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-400 whitespace-nowrap">
              <Trophy className="w-4 h-4" />
              <span className="min-[420px]:hidden">
                {awaitingRoomFinish ? 'Зачёт идёт…' : `№${summary.rankPosition} из ${summary.totalRacers}`}
              </span>
              <span className="hidden min-[420px]:inline">
                {awaitingRoomFinish ? 'Зачёт дуэли идёт…' : `${summary.rankPosition} место из ${summary.totalRacers}`}
              </span>
            </div>
            {summary.beatFriendName && (
              <div className="text-xs font-semibold text-emerald-400 mt-1">
                Ты обогнал {summary.beatFriendName}!
              </div>
            )}
          </div>
        </div>

        {rewardNotice && (
          <div className="mt-3 rounded-xl border border-emerald-300/25 bg-emerald-400/10 px-3 py-2 text-xs font-semibold leading-snug text-emerald-100">
            {rewardNotice}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3">
            <div className="text-slate-400">Макс. скорость</div>
            <div className="font-mono-num text-base font-bold text-white mt-0.5">
              {summary.maxSpeedKmh} км/ч
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3">
            <div className="text-slate-400">Пик комбо · колея</div>
            <div className="font-mono-num text-base font-bold text-sky-300 mt-0.5">
              ×{summary.peakCombo} · {summary.iceRutMeters} м
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3">
            <div className="text-slate-400">Обгоны и трюки</div>
            <div className="font-mono-num text-base font-bold text-white mt-0.5">
              {formatRuCount(summary.overtakes, 'обгон', 'обгона', 'обгонов')} · {formatRuCount(summary.tricksDone, 'трюк', 'трюка', 'трюков')}
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
              {formatRuCount(summary.crashCount, 'удар', 'удара', 'ударов')} · {summary.nearMissCount} впритирку
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3">
            <div className="text-slate-400">{summary.isOnlineDuel ? 'Награды дружеской дуэли' : 'Заработано в лиге'}</div>
            <div className="font-mono-num text-base font-bold text-amber-400 mt-0.5">
              +{summary.isOnlineDuel ? 0 : summary.frostTotal} FROST
            </div>
            {summary.isOnlineDuel ? (
              <div className="text-[11px] text-sky-300 mt-0.5">
                Валюта и рекорды начисляются в одиночных заездах Лиги
              </div>
            ) : (
              summary.frostSquadBonus > 0 && (
                <div className="text-[11px] text-emerald-400 font-mono-num">
                  вкл. +{summary.frostSquadBonus} от упряжки
                </div>
              )
            )}
          </div>
        </div>


        {summary.highlight && onReplayHighlight && (
          <button
            type="button"
            onClick={onReplayHighlight}
            className="mt-4 min-h-[48px] w-full rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-transform"
          >
            <Play className="w-4 h-4" />
            Смотреть лучший трюк в 3D
          </button>
        )}

        {isFirstFinish && !summary.isOnlineDuel && (
          <div className="mt-4 overflow-hidden rounded-xl border border-orange-300/25 bg-gradient-to-br from-orange-400/18 via-slate-900/90 to-sky-500/12">
            <div className="flex items-center gap-2.5 p-2.5">
              <svg viewBox="0 0 96 72" className="h-10 w-[52px] shrink-0 self-center" aria-hidden="true">
                <path d="M18 28 L28 6 L39 25 Z" fill="#c2410c" />
                <path d="M78 28 L68 6 L57 25 Z" fill="#c2410c" />
                <path d="M22 28 C24 12 72 12 74 28 C76 45 64 58 48 58 C32 58 20 45 22 28 Z" fill="#ea580c" />
                <path d="M35 39 C39 45 57 45 61 39 C58 54 38 54 35 39 Z" fill="#fff7ed" />
                <circle cx="37" cy="30" r="3" fill="#111827" />
                <circle cx="59" cy="30" r="3" fill="#111827" />
                <path d="M45 38 L51 38 L48 43 Z" fill="#111827" />
                <path d="M16 53 C4 49 4 34 14 29 C10 40 15 45 27 48 Z" fill="#fb923c" />
                <path d="M8 43 C4 39 5 34 10 31 C8 36 10 40 15 43 Z" fill="#fff7ed" />
              </svg>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-orange-300">
                  Первый финиш
                </div>
                <div className="mt-0.5 text-[13px] font-bold leading-snug text-white">
                  «Деревня встречает твой финиш.»
                </div>
              </div>
            </div>
            <div className="flex h-1.5">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className={`flex-1 ${i % 2 === 0 ? 'bg-amber-300/70' : 'bg-sky-300/45'}`} />
              ))}
            </div>
          </div>
        )}

        {newlyRestoredNodes.length > 0 && (
          <div className="mt-4 overflow-hidden rounded-xl border border-emerald-300/25 bg-gradient-to-br from-emerald-400/14 via-slate-900/95 to-amber-400/10">
            <div className="relative px-3.5 pt-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                Деревня оживает · маленькая сценка
              </div>
              <div className="relative mt-3 h-16 overflow-hidden rounded-lg bg-slate-950/45">
                <div className="absolute inset-x-5 bottom-2 h-px bg-white/15" />
                {[18, 44, 70].map((left, idx) => (
                  <div key={left} className="absolute bottom-2" style={{ left: `${left}%` }}>
                    <div className="h-5 w-8 rounded-sm border border-white/10 bg-slate-800" />
                    <div className="absolute -top-3 left-0 h-0 w-0 border-x-[16px] border-b-[12px] border-x-transparent border-b-orange-950" />
                    <div
                      className="village-cutscene-light absolute left-[12px] top-[8px] h-2 w-2 rounded-full bg-amber-300"
                      style={{ animationDelay: `${idx * 0.22}s` }}
                    />
                  </div>
                ))}
                <div className="absolute bottom-2 left-[8%] h-6 w-1.5 rounded bg-amber-900/80" />
                <div className="absolute bottom-7 left-[7.5%] h-2.5 w-2.5 rotate-45 bg-emerald-700" />
                <div className="absolute bottom-2 right-[7%] flex items-end gap-1">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="w-2.5 rounded-t-full bg-sky-100/85"
                      style={{ height: `${9 + i * 3}px` }}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-3 space-y-2 pb-3.5">
                {newlyRestoredNodes.slice(0, 2).map((node) => {
                  const resident = getVillageResidentForNode(node.id);
                  return (
                    <div key={node.id} className="flex items-start gap-2.5">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-slate-950"
                        style={{ backgroundColor: resident.color }}
                      >
                        {resident.name[0]}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">
                          {resident.name} · {node.title}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-emerald-100/80">«{resident.thanks}»</div>
                      </div>
                    </div>
                  );
                })}
                {newlyRestoredNodes.length > 2 && (
                  <div className="text-[11px] font-semibold text-emerald-200">
                    Ещё изменений у финиша: {newlyRestoredNodes.length - 2}.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {summary.isOnlineDuel && serverWarning && serverFinishTime === null && (
          <div className="mt-4 rounded-xl border border-rose-300/35 bg-rose-500/12 px-3.5 py-3">
            <div className="text-[11px] font-semibold text-rose-200">Финиш не попал в зачёт дуэли</div>
            <div className="mt-1 text-xs leading-snug text-rose-50/90">
              {serverWarning}. Локальное время оставлено на экране, но сервер не смог подтвердить его телеметрией после обрыва связи.
            </div>
          </div>
        )}

        {/* Live Online Room Standings */}
        {summary.isOnlineDuel && !roomResults && (
          <div className="mt-4 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3.5 py-3">
            <div className="text-[11px] font-semibold text-sky-300">Финиш зафиксирован</div>
            <div className="mt-1 text-xs leading-snug text-slate-200">
              Ждём соперника: итоговое место появится здесь, когда дуэль завершится.
            </div>
          </div>
        )}
        {summary.isOnlineDuel && roomResults && roomResults.length > 0 && (
          <div className="mt-4 rounded-xl bg-slate-900/95 border border-sky-400/25 overflow-hidden divide-y divide-white/10">
            <div className="px-3.5 py-2 text-[11px] font-semibold text-sky-300 bg-sky-500/10">
              {roomSettled ? 'Дружеская дуэль · без официального рейтинга' : 'Дуэль ещё идёт · место не финальное'}
            </div>
            {roomResults.map((r) => (
              <div
                key={r.id}
                className={`flex items-center justify-between px-3.5 py-2 text-xs ${
                  r.id === playerId ? 'bg-sky-500/15 font-bold text-white' : 'text-slate-200'
                }`}
              >
                <span className="truncate">
                  #{r.rank} · {r.name} <span className="text-slate-500 font-normal">{r.handle}</span>
                </span>
                <span className="font-mono-num text-amber-400 shrink-0">
                  {r.finishTime !== null ? `${r.finishTime.toFixed(2)}с` : roomSettled ? 'Не финишировал' : 'Едет...'}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[11px] font-semibold text-cyan-300">Испытания мастерства</div>
            <div className="text-[11px] font-mono-num text-slate-400">
              {completedMastery.length}/{MASTERY_CHALLENGES.length}
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {MASTERY_CHALLENGES.map((challenge) => {
              const completed = completedMastery.includes(challenge.id);
              const detail =
                challenge.id === 'canyon_clean'
                  ? summary.canyonTouches === 0
                    ? 'касаний 0'
                    : `касаний ${summary.canyonTouches}`
                  : challenge.id === 'near_miss_streak'
                    ? `серия ${Math.min(summary.bestNearMissStreak, 3)}/3`
                    : `приземлений ${summary.perfectLandings}`;
              return (
                <div
                  key={challenge.id}
                  title={challenge.description}
                  className={`min-w-0 rounded-lg border px-1.5 py-2 ${
                    completed
                      ? 'bg-emerald-400/12 border-emerald-300/35 text-white'
                      : 'bg-slate-950/55 border-white/10 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 text-[10px] leading-tight font-bold text-center">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${completed ? 'bg-emerald-300' : 'bg-slate-600'}`} />
                    <span className="min-w-0">{challenge.shortTitle}</span>
                  </div>
                  <div className={`mt-1 text-center text-[9px] font-mono-num whitespace-nowrap ${completed ? 'text-emerald-300' : 'text-slate-500'}`}>
                    {detail}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {history.length > 0 && (
        <div className="mt-4 rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[11px] font-semibold text-sky-300">Дневник гонщика</div>
            {progressDelta !== null && (
              <div className={`text-[11px] font-mono-num font-bold ${progressDelta >= 0 ? 'text-emerald-400' : 'text-rose-300'}`}>
                {progressDelta >= 0 ? 'быстрее' : 'медленнее'} на {Math.abs(progressDelta).toFixed(2)}с
              </div>
            )}
          </div>
          <div className="mt-2.5 flex h-11 items-end gap-1.5" aria-label="Последние результаты на этой трассе">
            {history.map((time, index) => {
              const barHeight = 9 + ((slowestHistory - time) / historyRange) * 25;
              const isCurrent = historyIncludesCurrent && index === history.length - 1;
              return (
                <div
                  key={`${time.toFixed(2)}-${index}`}
                  title={`${index + 1}-й заезд: ${time.toFixed(2)}с`}
                  style={{ height: `${barHeight}px` }}
                  className={`flex-1 rounded-t-md ${
                    isCurrent
                      ? time <= fastestHistory + 0.001
                        ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.35)]'
                        : 'bg-amber-300'
                      : 'bg-sky-500/45'
                  }`}
                />
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-slate-500 font-mono-num">
            <span>в дневнике: {formatRuCount(history.length, 'результат', 'результата', 'результатов')}</span>
            <span>лучший {fastestHistory.toFixed(2)}с</span>
          </div>
        </div>
        )}

        <div className="mt-4 rounded-xl bg-gradient-to-br from-amber-400/12 to-sky-400/10 border border-amber-300/20 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
            <Lightbulb className="w-3.5 h-3.5" />
            Тренер после заезда
          </div>
          <div className="mt-2 space-y-1.5">
            {coachTips.map((tip) => (
              <div key={tip} className="text-xs leading-relaxed text-slate-200">
                {tip}
              </div>
            ))}
            {summary.foxFinishLine && (
              <div className="pt-1 text-[11px] font-semibold leading-relaxed text-orange-200">
                Лиса: «{summary.foxFinishLine}»
              </div>
            )}
            <div className="pt-1 text-[11px] italic leading-relaxed text-amber-100/75">
              «{wisdomLine}»
            </div>
          </div>
        </div>

        </div>

        <div className="z-20 space-y-2.5 border-t border-white/10 bg-[#0b1528]/96 px-5 pb-3 pt-2.5 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={handleShareTelegram}
            className="min-h-[48px] w-full rounded-xl bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-transform"
          >
            <Share2 className="w-4 h-4" />
            Вызвать друзей в Telegram
          </button>

          {canShareToStory() && (
            <button
              type="button"
              onClick={handleShareStory}
              className="min-h-[44px] w-full rounded-xl bg-fuchsia-400/20 border border-fuchsia-300/35 hover:bg-fuchsia-400/28 text-fuchsia-100 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              Показать результат в Telegram Stories
            </button>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[44px] rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-xs font-semibold text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Готово' : 'Ссылка'}
            </button>

            <button
              type="button"
              onClick={onRaceAgain}
              className="min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {summary.isOnlineDuel ? 'В лобби' : 'Реванш'}
            </button>

            <button
              type="button"
              onClick={onCloseToMenu}
              className="min-h-[44px] rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
            >
              В меню
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
