import type { Race } from './race';

// Invitations and team practice must use the same rules as the Worker.
export function raceMode(query: URLSearchParams, multiplayer: boolean) {
  const requested = query.get('feel');
  const classic = !multiplayer && (requested === 'classic' || (requested === null && query.has('beat')));
  const experiment = !multiplayer && (requested === '5' || requested === '5.1' || requested === '5.2') && query.get('run') === 'bridge';
  const slalom = multiplayer || (!classic && requested !== '2');
  const links = slalom && !experiment && (multiplayer || requested !== '3');
  const feel = experiment ? requested : classic ? 'classic' : links ? '4.1' : slalom ? '3' : '2';
  const prefix = classic ? '' : 'v' + feel.replace('.', '') + '-';
  const recordKey = (sprint: boolean) => 'lanterns-' + prefix + 'best-' + (sprint ? 'bridge' : 'full');
  return { classic, experiment, slalom, links, feel, recordKey };
}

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
