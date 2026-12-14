import type { Race } from './race';
import { DISABLED_PLAYGROUND_MODE, playgroundModeFromQuery } from './playground';

// Invitations and team practice must use the same rules as the Worker.
export function raceMode(query: URLSearchParams, multiplayer: boolean) {
  const requested = query.get('feel');
  const classic = !multiplayer && (requested === 'classic' || (requested === null && query.has('beat')));
  const home = !multiplayer && requested === '5.7' && query.get('run') === 'home';
  const sprintExperiment = !multiplayer && (requested === '5' || requested === '5.1' || requested === '5.2' || requested === '5.3' || requested === '5.4' || requested === '5.5' || requested === '5.6') && query.get('run') === 'bridge';
  const experiment = home || sprintExperiment;
  const slalom = multiplayer || (!classic && requested !== '2');
  const links = slalom && !experiment && (multiplayer || requested !== '3');
  const feel = experiment ? requested : classic ? 'classic' : links ? '4.1' : slalom ? '3' : '2';
  const prefix = classic ? '' : 'v' + feel.replace('.', '') + '-';
  const recordKey = (sprint: boolean) => 'lanterns-' + prefix + 'best-' + (sprint ? 'bridge' : 'full');
  const glide = feel === '5.7' || feel === '5.3' || feel === '5.4' || feel === '5.5' || feel === '5.6';
  const outing = feel === '5.2' || glide ? feel : undefined;
  const winter = !!outing;
  const guided = winter || feel === '5.1';
  const playground = home && !multiplayer ? playgroundModeFromQuery(query) : DISABLED_PLAYGROUND_MODE;
  return { home, classic, experiment, slalom, links, feel, recordKey, glide, winter, guided, outing, playground } as const;
}

export type RaceMode = ReturnType<typeof raceMode>;

export function nextRunTip(r: Race) {
  if (!r.banksWon) return 'Следуй за Искрой на правый борт и отпусти палец на выходе.';
  if (!r.perfects) return 'Разгон получился! Отпусти палец, когда шкала заполнится.';
  if (!r.crossed) return 'Отличная дуга! Попробуй прыгнуть с трамплина между фонарями.';
  if (!r.landings) return 'Ты на мосту! В следующий раз нажми «Посадка» перед касанием.';
  if (r.tricks) return 'Дуга, сальто и мягкая посадка! Попробуй повторить серию чуть быстрее.';
  return 'Идеальная дуга и мягкая посадка! Попробуй добавить сальто в начале прыжка.';
}

export function frameP95(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0;
}
