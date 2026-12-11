import React from 'react';
import { Flame, Pause, Play, RotateCw, Snowflake, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { NITRO_ACTIVATION_COST } from '../data/gameData';
import { LiveTelemetry } from '../types/game';
import type { TutorialStep } from '../utils/tutorial';

interface RaceHudProps {
  telemetry: LiveTelemetry;
  muted: boolean;
  paused: boolean;
  showTutorialHints: boolean;
  tutorialStep: TutorialStep | null;
  rivalEmote: { fromName: string; emoji: string } | null;
  onlineStatus: 'disconnected' | 'connecting' | 'connected' | null;
  onToggleMute: () => void;
  onResumeRace: () => void;
  onPauseRace: () => void;
  onTriggerAction: () => void;
  onTriggerWave: () => void;
  onSendEmote: (emoji: string) => void;
  onAbortRace: () => void;
}

export const RaceHud: React.FC<RaceHudProps> = ({
  telemetry,
  muted,
  paused,
  showTutorialHints,
  tutorialStep,
  rivalEmote,
  onlineStatus,
  onToggleMute,
  onResumeRace,
  onPauseRace,
  onTriggerAction,
  onTriggerWave,
  onSendEmote,
  onAbortRace,
}) => {
  const [confirmExit, setConfirmExit] = React.useState(false);
  const progressPct = Math.min(100, (telemetry.distance / telemetry.totalDistance) * 100);
  const inputsLocked = paused || telemetry.countdown > 0;
  const canBoost = telemetry.nitroCharge >= NITRO_ACTIVATION_COST && !telemetry.nitroActive;
  const trickSlotsOpen = telemetry.airborne && telemetry.flipsDoneThisJump < 2;
  const actionReady = !inputsLocked && (trickSlotsOpen || canBoost);
  const waveReady = !inputsLocked && telemetry.waveCharge >= 100;
  const aheadLeader = telemetry.gapMeters >= 0;
  const bannerIsPenalty = telemetry.bannerEvent
    ? /НЕ ДОВЕРНУЛ|УДАР|НАКРЫЛО|ЛЕДЯНАЯ ВОЛНА ОТ/.test(telemetry.bannerEvent)
    : false;
  const compactZoneLabel =
    telemetry.zonePhase === 'canyon' ? 'Каньон' : telemetry.zonePhase === 'village' ? 'Деревня' : 'Плато';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 tg-safe-top tg-safe-bottom">
      {/* Incoming Frost Wave edge flash */}
      {telemetry.incomingWaveFlash > 0 && (
        <div
          className="pointer-events-none absolute inset-0 border-4 border-cyan-300/70 transition-opacity"
          style={{
            opacity: telemetry.incomingWaveFlash * 0.75,
            boxShadow: 'inset 0 0 64px rgba(34, 211, 238, 0.55)',
          }}
        />
      )}

      {/* Top Row: Compact Telemetry */}
      <div className="flex items-start justify-between gap-2">
        {/* Left: Timer, Rank, Gap & Distance */}
        <div className="pointer-events-auto rounded-2xl bg-slate-950/85 border border-white/10 px-3 min-[420px]:px-4 py-2.5 w-[132px] min-[420px]:w-auto min-[420px]:min-w-[176px] min-w-0 shrink-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono-num text-xl min-[420px]:text-2xl font-bold text-white tracking-tight">
              {telemetry.elapsedTime.toFixed(2)}с
            </span>
            <span className="text-[10px] min-[420px]:text-xs font-semibold text-sky-400 whitespace-nowrap">
              <span className="min-[420px]:hidden">
                {telemetry.countdown > 0 ? `—/${telemetry.totalRacers}` : `${telemetry.rankPosition}/${telemetry.totalRacers}`}
              </span>
              <span className="hidden min-[420px]:inline">
                {telemetry.countdown > 0 ? `—/${telemetry.totalRacers}` : `${telemetry.rankPosition}/${telemetry.totalRacers} место`}
              </span>
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono-num">
            <span className="text-slate-300 whitespace-nowrap">
              {telemetry.distance}/{telemetry.totalDistance}<span className="hidden min-[420px]:inline"> м</span>
            </span>
            {telemetry.elapsedTime > 1 && (
              <span className={aheadLeader ? 'text-emerald-400 font-semibold' : 'text-orange-400 font-semibold'}>
                {aheadLeader ? `+${telemetry.gapMeters} м` : `−${Math.abs(telemetry.gapMeters)} м`}
              </span>
            )}
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-transform duration-100 origin-left"
              style={{ transform: `scaleX(${Math.max(0.02, progressPct / 100)})` }}
            />
          </div>
          <div
            className={`mt-1 text-[11px] font-medium truncate ${
              telemetry.zonePhase === 'canyon'
                ? 'text-cyan-300'
                : telemetry.zonePhase === 'village'
                  ? 'text-amber-300'
                  : 'text-slate-300'
            }`}
          >
            <span className="min-[420px]:hidden">{compactZoneLabel}</span>
            <span className="hidden min-[420px]:inline">{telemetry.zoneLabel}</span>
          </div>
        </div>

        {/* Right: Speed, Combo, Earned FROST & Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <div className="rounded-2xl bg-slate-950/85 border border-white/10 px-2 min-[420px]:px-3.5 py-2 text-right w-[84px] min-[420px]:w-auto min-w-0 overflow-hidden">
            <div className="font-mono-num text-lg min-[420px]:text-xl font-bold text-white leading-none whitespace-nowrap">
              {telemetry.speedKmh} <span className="text-xs font-medium text-slate-400">км/ч</span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-2 text-[10px] min-[420px]:text-xs font-mono-num">
              {telemetry.comboCount > 1 && (
                <span className={`font-bold ${telemetry.feverMode ? 'text-amber-300' : 'text-sky-300'}`}>
                  ×{telemetry.comboCount}
                </span>
              )}
              {!onlineStatus && telemetry.frostEarned > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-400 whitespace-nowrap">
                  +{telemetry.frostEarned}
                  <Snowflake className="h-3 w-3 min-[420px]:hidden" />
                  <span className="ml-1 hidden min-[420px]:inline">FROST</span>
                </span>
              )}
            </div>
            {onlineStatus && onlineStatus !== 'connected' && (
              <div className={`mt-1 text-[9px] font-bold uppercase tracking-wide ${onlineStatus === 'connecting' ? 'text-amber-300' : 'text-rose-300'}`}>
                {onlineStatus === 'connecting' ? 'Возврат связи…' : 'Нет связи'}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-950/85 border border-white/10 text-slate-200 hover:bg-slate-900 active:scale-95 transition-transform"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={telemetry.isOnlineDuel ? () => setConfirmExit(true) : onPauseRace}
            aria-label={telemetry.isOnlineDuel ? 'Выйти из дуэли' : 'Пауза заезда'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-950/85 border border-white/10 text-slate-200 hover:bg-slate-900 active:scale-95 transition-transform"
          >
            {telemetry.isOnlineDuel ? <X className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Peripheral race event rail: keep the centre of the track clear while riding */}
      {!paused && telemetry.countdown === 0 && (
        <div className="ice-event-rail pointer-events-none absolute left-3 top-[30%] z-30 flex w-[148px] flex-col items-start gap-1.5 min-[420px]:w-[188px]">
          {rivalEmote && (
            <div className="max-w-full truncate rounded-lg bg-sky-500/90 px-2.5 py-1 text-[10px] font-bold text-slate-950 shadow-lg min-[420px]:text-xs">
              {rivalEmote.emoji} {rivalEmote.fromName}
            </div>
          )}

          {telemetry.bannerEvent && (
            <div
              className={`max-w-full rounded-lg border px-2.5 py-1.5 text-[10px] font-display font-bold leading-tight text-white shadow-lg backdrop-blur-sm min-[420px]:px-3 min-[420px]:text-xs ${
                bannerIsPenalty ? 'border-rose-300/50 bg-rose-950/88' : 'border-sky-300/40 bg-slate-950/82'
              }`}
            >
              {telemetry.bannerEvent}
            </div>
          )}

          <div className="flex flex-col items-start gap-1 text-[10px] font-semibold min-[420px]:text-xs">
            {telemetry.distance > 45 && telemetry.feverMode && (
              <span className="rounded-md bg-amber-400 px-2 py-0.5 font-bold text-slate-950 shadow-md">
                Драйв ×5
              </span>
            )}
            {telemetry.distance > 45 && telemetry.onIceRut && (
              <span className="rounded-md bg-sky-500/90 px-2 py-0.5 text-slate-950 shadow-md">
                Колея · разгон
              </span>
            )}
            {telemetry.distance > 45 && telemetry.inSlipstream && (
              <span className="max-w-full truncate rounded-md bg-amber-400/95 px-2 py-0.5 text-slate-950 shadow-md">
                Слипстрим: {telemetry.slipstreamTargetName}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Center: Countdown, Pause or first-run tutorial */}
      <div className="flex flex-col items-center justify-center text-center">
        {confirmExit ? (
          <div className="pointer-events-auto rounded-3xl bg-slate-950/92 border border-orange-300/35 px-6 py-5 shadow-2xl">
            <div className="text-xs font-semibold tracking-wide text-orange-300">Покинуть дуэль?</div>
            <div className="mt-1 text-sm font-semibold text-white">Соперник продолжит спуск без тебя.</div>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="min-h-[44px] rounded-xl bg-sky-400 px-4 font-display text-sm font-extrabold text-slate-950"
              >
                Остаться
              </button>
              <button
                type="button"
                onClick={onAbortRace}
                className="min-h-[44px] rounded-xl bg-slate-900 border border-white/10 px-4 text-sm font-semibold text-slate-200"
              >
                Выйти
              </button>
            </div>
          </div>
        ) : paused ? (
          <div className="pointer-events-auto rounded-3xl bg-slate-950/92 border border-sky-300/35 px-7 py-6 shadow-2xl">
            <div className="text-xs font-semibold text-sky-300 tracking-wide">Пауза спуска</div>
            <div className="font-display text-3xl font-extrabold text-white mt-1">Сани ждут</div>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onResumeRace}
                className="min-h-[48px] px-5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-extrabold text-sm flex items-center gap-2"
              >
                <Play className="w-4 h-4" />
                Продолжить
              </button>
              <button
                type="button"
                onClick={onAbortRace}
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 border border-white/10 text-slate-200 font-semibold text-sm"
              >
                Выйти
              </button>
            </div>
          </div>
        ) : telemetry.countdown > 0 ? (
          <div className="-translate-y-24 rounded-2xl border border-amber-300/35 bg-slate-950/72 px-6 py-3 shadow-xl backdrop-blur-sm">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">
              {telemetry.isOnlineDuel ? 'Живая дуэль' : 'К старту готов'}
            </div>
            <div className="font-display text-5xl font-extrabold leading-none text-white mt-1 tabular-nums">
              {telemetry.countdown}
            </div>
            {showTutorialHints && (
              <div className="mt-2 max-w-[230px] text-[11px] font-semibold leading-snug text-slate-100">
                Держи линию к стартовым воротам
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            {showTutorialHints && tutorialStep && (
              <div className="tg-tutorial-chip-top absolute left-1/2 z-30 w-[min(252px,calc(100vw-32px))] -translate-x-1/2 rounded-xl bg-sky-500/92 px-3 py-1.5 text-center text-[11px] font-bold leading-snug text-slate-950 shadow-lg">
                {tutorialStep === 'steer' && '1/4 · Потяни палец влево или вправо — почувствуй кант'}
                {tutorialStep === 'rut' && '2/4 · Теперь поймай голубую ледяную колею'}
                {tutorialStep === 'trick' &&
                  (telemetry.airborne ? '3/4 · В воздухе жми «Трюк 360°»' : '3/4 · Найди трамплин и сделай трюк')}
                {tutorialStep === 'nitro' && '4/4 · Финальный шаг: включи Термо-Нитро'}
                {tutorialStep === 'done' && 'Готово! Теперь держи линию и лети к финишу'}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Row: Nitro Meter, Emotes (in duel), Frost Wave & Nitro/Trick */}
      <div className="flex items-end justify-between gap-2">
        <div className="flex flex-col gap-2">
          {telemetry.foxLine && !paused && telemetry.countdown === 0 && (
            <div className="pointer-events-none flex w-[148px] min-[420px]:w-[232px] items-end gap-1.5">
              <svg viewBox="0 0 48 40" className="h-7 w-8 min-[420px]:h-9 min-[420px]:w-11 shrink-0 drop-shadow-lg" aria-hidden="true">
                <path d="M10 15 L16 2 L22 14 Z" fill="#c2410c" />
                <path d="M38 15 L32 2 L26 14 Z" fill="#c2410c" />
                <path d="M11 15 C13 5 35 5 37 15 C39 27 31 35 24 35 C17 35 9 27 11 15 Z" fill="#ea580c" />
                <path d="M18 24 C21 29 27 29 30 24 C28 33 20 33 18 24 Z" fill="#fff7ed" />
                <circle cx="19" cy="17" r="1.8" fill="#111827" />
                <circle cx="29" cy="17" r="1.8" fill="#111827" />
                <path d="M22 23 L26 23 L24 26 Z" fill="#111827" />
              </svg>
              <div className="min-w-0 flex-1 rounded-2xl rounded-bl-sm border border-orange-200/30 bg-slate-950/88 px-2.5 py-2 text-[10px] min-[420px]:text-[11px] font-semibold leading-snug text-orange-50 shadow-xl">
                {telemetry.foxLine}
              </div>
            </div>
          )}

          {telemetry.isOnlineDuel && telemetry.countdown === 0 && (
            <div className="pointer-events-auto flex items-center gap-1.5">
              {[
                { emoji: '🔥', Icon: Flame, tone: 'text-orange-300' },
                { emoji: '❄️', Icon: Snowflake, tone: 'text-cyan-300' },
                { emoji: '⚡', Icon: Zap, tone: 'text-amber-300' },
              ].map(({ emoji, Icon, tone }) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendEmote(emoji)}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-950/85 border border-white/10 hover:bg-slate-800 active:scale-90 transition-transform flex items-center justify-center"
                  aria-label={`Отправить реакцию ${emoji}`}
                >
                  <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          <div className="pointer-events-auto rounded-2xl bg-slate-950/85 border border-white/10 px-2.5 min-[420px]:px-4 py-3 w-[94px] min-[420px]:w-44 sm:w-56">
            <div className="flex items-center justify-between text-xs font-medium text-slate-300">
              <span className="flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden min-[420px]:inline">Термо-Нитро</span>
              </span>
              <span className="font-mono-num text-white">{telemetry.nitroCharge}%</span>
            </div>
            <div className="mt-2 h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-transform duration-100 origin-left ${
                  telemetry.nitroActive ? 'bg-amber-400' : canBoost ? 'bg-sky-400' : 'bg-slate-500'
                }`}
                style={{ transform: `scaleX(${Math.max(0.02, telemetry.nitroCharge / 100)})` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-400 leading-tight hidden sm:block">
              Пальцем или A / D · Влетай на разгонные полосы и в колею
            </p>
          </div>
        </div>

        <div className="pointer-events-none flex flex-col items-end gap-1.5 min-[420px]:flex-row min-[420px]:items-end shrink-0">
          <button
            type="button"
            onClick={onTriggerWave}
            disabled={!waveReady}
            className={`pointer-events-auto min-h-[52px] min-w-[46px] px-1.5 min-[420px]:px-3.5 py-2 rounded-2xl font-display font-bold text-[10px] min-[420px]:text-xs flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 whitespace-nowrap shrink-0 border ${
              waveReady
                ? 'bg-cyan-300 text-slate-950 border-white shadow-lg'
                : 'bg-slate-950/85 text-slate-400 border-white/10'
            }`}
          >
            <Snowflake className="w-4 h-4" />
            <span>
              {waveReady ? (
                <>
                  <span className="min-[420px]:hidden">{telemetry.isOnlineDuel ? 'Волна' : 'Рывок'}</span>
                  <span className="hidden min-[420px]:inline">
                    {telemetry.isOnlineDuel ? 'Волна (E)' : 'Крио-рывок (E)'}
                  </span>
                </>
              ) : (
                `${telemetry.waveCharge}%`
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={onTriggerAction}
            disabled={!actionReady}
            className={`pointer-events-auto min-h-[64px] min-w-[92px] min-[420px]:min-w-[128px] sm:min-w-[142px] px-2.5 min-[420px]:px-4 py-3 rounded-2xl font-display font-bold text-[11px] min-[420px]:text-sm flex items-center justify-center gap-1.5 min-[420px]:gap-2 transition-transform active:scale-95 whitespace-nowrap shrink-0 border ${
              trickSlotsOpen && !inputsLocked
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-lg'
                : canBoost && !inputsLocked
                  ? 'bg-sky-400 text-slate-950 border-sky-200 shadow-lg'
                  : 'bg-slate-950/85 text-slate-500 border-white/10'
            }`}
          >
            {telemetry.countdown > 0 ? (
              <>
                <Zap className="w-5 h-5" />
                Жди старт
              </>
            ) : telemetry.airborne ? (
              <>
                <RotateCw className="w-5 h-5" />
                {telemetry.flipsDoneThisJump === 0
                  ? 'Трюк 360°'
                  : telemetry.flipsDoneThisJump === 1
                    ? '2-й оборот'
                    : 'Сальто идёт'}
              </>
            ) : (
              <>
                <Zap className="w-5 h-5" />
                {telemetry.nitroActive ? 'Буст!' : 'Нитро'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
