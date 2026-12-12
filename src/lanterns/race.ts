import {
  bankAt,
  clamp,
  ease,
  FINISH,
  FORK,
  forkWidth,
  guide,
  jumps,
  lights,
  limitX,
  mix,
  rampHalfWidth,
  roadY,
  SPRINT,
  STEP,
} from './course';

export type Phase = 'ready' | 'run' | 'paused' | 'arrival' | 'result';
export type Effect =
  | 'jump'
  | 'flip'
  | 'land'
  | 'miss'
  | 'carve'
  | 'spark'
  | 'boost'
  | 'finish'
  | 'bridge'
  | 'canyon'
  | 'village';
export const sprintTime = 14.8;
export const kiraTime = 63.2;

export function newRace(sprint: boolean) {
  return {
    phase: 'ready' as Phase,
    sprint,
    z: sprint ? SPRINT.start : 0,
    end: sprint ? SPRINT.end : FINISH,
    time: 0,
    arrival: 0,
    x: 0,
    vx: 0,
    speed: sprint ? 57 : 0,
    air: 0,
    jumpLength: 0,
    lip: 0,
    spin: 0,
    flips: 0,
    tricks: 0,
    high: false,
    crossed: false,
    bankReady: false,
    lastBank: -1,
    banksWon: 0,
    boost: 0,
    charge: 0.55,
    skid: 0,
    earned: new Set<number>(),
    notice: '',
    noticeUntil: 0,
    segmentStart: 0,
    split: 0,
  };
}
export type Race = ReturnType<typeof newRace>;

function notice(r: Race, text: string) {
  r.notice = text;
  r.noticeUntil = r.time + 1.35;
}

export function action(r: Race, effect: (id: Effect) => void) {
  if (r.phase !== 'run') return;
  if (r.air > 0) {
    if (r.flips < 2 && r.spin >= r.flips - 0.12) {
      r.flips++;
      effect('flip');
    }
  } else if (r.charge >= 0.5 && r.boost < 0.1) {
    r.charge -= 0.5;
    r.boost = 1.65;
    effect('boost');
  }
}

export function riderY(r: Race) {
  if (!r.air) return roadY(r.z, r.x, r.high);
  const progress = clamp((r.z - r.lip) / r.jumpLength, 0, 1);
  const height = r.lip === FORK.lip ? 8 : 6;
  // Aim for the deck while airborne. Blend down to the bypass after a miss.
  const end = r.lip + r.jumpLength;
  const landing =
    r.lip === FORK.lip && !r.high
      ? mix(roadY(end, r.x, true), roadY(end, r.x, false), ease(FORK.decision, end, r.z))
      : roadY(end, r.x, r.high);
  return mix(roadY(r.lip, guide(r.lip), false), landing, progress) + height * 4 * progress * (1 - progress);
}

export function rival(r: Race) {
  const start = r.sprint ? SPRINT.start : 0;
  const goal = r.sprint ? sprintTime : kiraTime;
  const distance = r.end - start;
  // A short launch acceleration, followed by the same fixed time trial on every run.
  const progress = r.sprint ? r.time / goal : (r.time - 1.2 * (1 - Math.exp(-r.time / 1.2))) / (goal - 1.2);
  const z = Math.min(r.end + 20, start + progress * distance);
  const high = z >= FORK.decision && z < FORK.merge;
  const x = (high ? Math.min(-3, guide(z)) : guide(z)) + 2.7 * (1 - ease(start, start + 70, z));
  const lip = jumps.find((p) => z > p && z < p + (p === FORK.lip ? 120 : 92));
  let y = roadY(z, x, high);
  if (lip) {
    const length = lip === FORK.lip ? 120 : 92;
    const p = (z - lip) / length;
    y =
      mix(roadY(lip, guide(lip), false), roadY(lip + length, guide(lip + length), lip === FORK.lip), p) +
      28 * p * (1 - p);
  }
  return { x, z, y, high };
}

export function tick(r: Race, steer: number, effect: (id: Effect) => void) {
  if (r.phase === 'arrival') {
    r.arrival += STEP;
    if (r.arrival > (r.sprint ? 0.7 : 3.25)) r.phase = 'result';
    return;
  }
  if (r.phase !== 'run') return;
  r.time += STEP;
  const before = r.z;
  const bank = bankAt(r.z);
  const onLine = Math.abs(r.x - guide(r.z)) < 1.6 && !r.air;
  r.boost = Math.max(0, r.boost - STEP);
  r.skid = Math.max(0, r.skid - STEP);
  r.charge = Math.min(1, r.charge + STEP * (onLine ? 0.068 : 0.006));

  if (bank) {
    const height = r.x * bank.side;
    if (r.lastBank !== bank.start && height > 7.5 && r.z > bank.start + 40 && r.z < bank.end - 50)
      r.bankReady = true;
    if (r.bankReady && height < 6.8) {
      r.bankReady = false;
      if (r.z > bank.start + 83 && r.z < bank.end - 2) {
        r.lastBank = bank.start;
        r.banksWon++;
        r.boost = Math.max(r.boost, 2);
        effect('carve');
        notice(r, 'Чистый вираж');
      }
    }
  } else r.bankReady = false;

  const branchBonus = (r.high ? 9 : -9) * forkWidth(r.z);
  const targetSpeed =
    56 +
    (onLine ? 8 : 0) +
    (r.boost > 0 ? 24 : 0) +
    branchBonus -
    (r.skid > 0 ? 23 : 0) -
    (Math.abs(r.x) > 10 ? 8 : 0);
  r.speed += clamp(targetSpeed - r.speed, -36 * STEP, 26 * STEP);
  r.z += r.speed * STEP;

  const edgePull = bank && Math.abs(steer) < 0.12 ? -bank.side * Math.max(0, r.x * bank.side - 1) * 1.9 : 0;
  r.vx = mix(r.vx, steer * (r.air ? 13 : 19) + edgePull, STEP * (r.air ? 5 : 10));
  r.x += r.vx * STEP;
  // Funnel both sides through the centre of the finish arch and into the reunion.
  if (!r.sprint && r.z > r.end - 62) {
    r.x *= 1 - STEP * 15 * ease(r.end - 62, r.end - 10, r.z);
  }
  if (before < FORK.decision && r.z >= FORK.decision) {
    r.high = r.lip === FORK.lip && r.air > 0 && r.x <= -3;
    r.crossed = r.high;
    if (!r.high && r.lip === FORK.lip) {
      r.skid = 0.85;
      notice(r, 'Нижняя тропа');
    }
  }
  if (r.z >= FORK.merge) r.high = false;
  const allowed = limitX(r.z, r.x, r.high);
  if (allowed !== r.x) {
    r.vx = 0;
    r.x = allowed;
  }

  for (const lip of jumps) {
    if (before < lip && r.z >= lip && Math.abs(r.x - guide(lip)) <= rampHalfWidth) {
      r.lip = lip;
      r.jumpLength = lip === FORK.lip ? 120 : 92;
      r.air = STEP;
      r.spin = 0;
      r.flips = 0;
      effect('jump');
    }
  }
  if (r.air) {
    r.air += STEP;
    r.spin = Math.min(r.flips, r.spin + STEP * 1.95);
    if (r.z >= r.lip + r.jumpLength) {
      r.air = 0;
      if (r.spin < r.flips - 0.04) {
        effect('miss');
        r.skid = 0.8;
        notice(r, 'Поздний оборот');
      } else {
        if (r.flips) {
          r.tricks += r.flips;
          r.boost = Math.max(r.boost, 0.55 * r.flips);
          notice(r, r.flips === 2 ? 'Двойное сальто' : 'Чистое сальто');
        }
        effect(r.high ? 'bridge' : 'land');
      }
    }
  }
  lights.forEach((z, i) => {
    if (before < z && r.z >= z && Math.abs(r.x - guide(z)) < 2.1 && !r.air) {
      r.earned.add(i);
      r.charge = Math.min(1, r.charge + 0.09);
      effect('spark');
    }
  });
  if (before < 1325 && r.z >= 1325) effect('canyon');
  if (before < 2650 && r.z >= 2650) effect('village');
  if (before < SPRINT.start && r.z >= SPRINT.start) r.segmentStart = r.time;
  if (before < SPRINT.end && r.z >= SPRINT.end) r.split = r.time - r.segmentStart;
  if (r.z >= r.end) {
    r.z = r.end;
    r.phase = 'arrival';
    effect('finish');
  }
}

export function hint(r: Race) {
  const bank = bankAt(r.z);
  if (r.z >= 1690 && r.z < 1810) return 'Слева объезд · справа мост';
  if (r.time < r.noticeUntil) return r.notice;
  if (r.z < 145 || (r.sprint && r.z < 1520)) return 'Веди пальцем влево и вправо';
  if (r.z > 158 && r.z < 245) return 'Голубая линия заряжает нитро';
  if (r.air && !r.flips && r.z < 400) return 'В воздухе нажми «Сальто»';
  if (bank && r.z < bank.end - 40) {
    if (r.bankReady) return r.z > bank.start + 94 ? 'Отпусти палец' : 'Удерживай линию';
    if (r.z < bank.start + 92) return bank.side < 0 ? 'На правый борт' : 'На левый борт';
  }

  if (r.z >= 1810 && r.z < 1890 && r.air) return 'Держись справа';
  if (r.z >= 1910 && r.z < 2050) return r.high ? 'Лисий мост' : 'Нижняя тропа';
  return '';
}
