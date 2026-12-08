import React, { useState } from 'react';
import { Check, Copy, RotateCcw, Share2, Swords, Trophy } from 'lucide-react';
import { TRACK_CONFIGS } from '../data/gameData';
import { RunSummary } from '../types/game';
import { RoomResultEntry } from '../types/multiplayer';
import { buildChallengeShareUrl, saveShortChallenge, shareViaTelegram } from '../utils/telegram';

interface PostRunModalProps {
  summary: RunSummary;
  roomResults: RoomResultEntry[] | null;
  playerId: string;
  onRaceAgain: () => void;
  onCloseToMenu: () => void;
  onShareSuccess: () => void;
}

export const PostRunModal: React.FC<PostRunModalProps> = ({
  summary,
  roomResults,
  playerId,
  onRaceAgain,
  onCloseToMenu,
  onShareSuccess,
}) => {
  const [copied, setCopied] = useState(false);
  const trackName = TRACK_CONFIGS[summary.trackId].name;
  const ownRoomResult = summary.isOnlineDuel ? roomResults?.find((r) => r.id === playerId) : null;
  const serverFinishTime = ownRoomResult?.finishTime ?? null;
  const displayFinishTime = serverFinishTime ?? summary.finishTime;
  const serverAdjusted = serverFinishTime !== null && Math.abs(serverFinishTime - summary.finishTime) > 0.005;

  const fallbackChallengeUrl = buildChallengeShareUrl(summary.recordedGhost);
  const shareText = `Я пролетел «${trackName}» за ${summary.finishTime.toFixed(2)}с (${summary.maxSpeedKmh} км/ч)! Жми на ссылку и попробуй обогнать моего призрака в Telegram.`;

  const resolveBestChallengeUrl = async () => {
    const shortId = await saveShortChallenge(summary.recordedGhost);
    if (shortId) {
      const tgAppUrl = (import.meta.env.VITE_TG_APP_URL as string | undefined)?.trim();
      if (tgAppUrl) {
        const sep = tgAppUrl.includes('?') ? '&' : '?';
        return `${tgAppUrl}${sep}startapp=${shortId}`;
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      url.searchParams.delete('challenge');
      url.searchParams.set('cid', shortId);
      return url.toString();
    }
    return fallbackChallengeUrl;
  };

  const handleShareTelegram = async () => {
    onShareSuccess();
    const url = await resolveBestChallengeUrl();
    shareViaTelegram(url, shareText);
  };

  const handleCopyLink = async () => {
    onShareSuccess();
    const url = await resolveBestChallengeUrl();
    navigator.clipboard?.writeText(`${shareText}\n${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-slate-950/75 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0b1528] border border-white/15 p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto sheet-scroll">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-sky-400 flex items-center gap-1.5">
              {summary.isOnlineDuel && <Swords className="w-3.5 h-3.5" />}
              {trackName} · {summary.isNewBest ? 'Новый рекорд' : 'Финиш'}
            </div>
            <div className="font-mono-num text-4xl font-extrabold text-white mt-1">
              {displayFinishTime.toFixed(2)}с
            </div>
            {serverAdjusted && <div className="text-[11px] text-slate-400 mt-0.5">зачётное время сервера</div>}
          </div>

          <div className="text-right">
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-400">
              <Trophy className="w-4 h-4" />
              {summary.rankPosition} место из {summary.totalRacers}
            </div>
            {summary.beatFriendName && (
              <div className="text-xs font-semibold text-emerald-400 mt-1">
                Вы обогнали {summary.beatFriendName}!
              </div>
            )}
          </div>
        </div>

        {/* Live Online Room Standings */}
        {summary.isOnlineDuel && roomResults && roomResults.length > 0 && (
          <div className="mt-4 rounded-xl bg-slate-900/95 border border-sky-400/25 overflow-hidden divide-y divide-white/10">
            <div className="px-3.5 py-2 text-[11px] font-semibold text-sky-300 bg-sky-500/10">
              Зачёт онлайн-дуэли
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
                  {r.finishTime !== null ? `${r.finishTime.toFixed(2)}с` : 'Едет...'}
                </span>
              </div>
            ))}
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
            <div className="text-slate-400">Пик комбо и колея</div>
            <div className="font-mono-num text-base font-bold text-sky-300 mt-0.5">
              ×{summary.peakCombo} · {summary.iceRutMeters} м
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3">
            <div className="text-slate-400">Обгоны и трюки</div>
            <div className="font-mono-num text-base font-bold text-white mt-0.5">
              {summary.overtakes} обг. · {summary.tricksDone} трюк.
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3">
            <div className="text-slate-400">Заработано в Лиге</div>
            <div className="font-mono-num text-base font-bold text-amber-400 mt-0.5">
              +{summary.frostTotal} FROST
            </div>
            {summary.frostSquadBonus > 0 && (
              <div className="text-[11px] text-emerald-400 font-mono-num">
                вкл. +{summary.frostSquadBonus} от упряжки
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={handleShareTelegram}
            className="min-h-[48px] w-full rounded-xl bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-transform"
          >
            <Share2 className="w-4 h-4" />
            Вызвать друзей на моего призрака в Telegram
          </button>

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
