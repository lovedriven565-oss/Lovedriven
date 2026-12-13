import { gates, sprintGates, exitDirection, gatePose } from './slalom';
import {
  blueIce, foxChannel, windowAt,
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
  | 'gate'
  | 'chain'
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
export const sprintTime = 14.1;
export const kiraTime = 63.2;
export const TEAM_GOAL = 3;
export const TEAM_WINDOW = 1.25;
export const TEAM_BOOST_INPUT = 4096;
export type TeamCrossing = { frame: number; high: boolean };

export function teamGateMatches(index: number, a: TeamCrossing, b: TeamCrossing) {
  return Math.abs(a.frame - b.frame) <= Math.round(TEAM_WINDOW / STEP) &&
    (!sprintGates[index].fork || a.high === b.high);
}

export function newRace(sprint: boolean, classic = false, slalom = !classic, links = slalom, outing?: '5.2' | '5.3') {
  const winter = sprint && !!outing;
  const glide = winter && outing === '5.3';
  return {
    phase: 'ready' as Phase,
    sprint,
    winter,
    glide,
    classic,
    slalom,
    links,
    turnDir: 0,
    turnX: 0,
    turnUntil: 0,
    turns: 0,
    foxMeters: 0,
    foundFox: false,
    gatesHit: 0,
    nextGate: 0,
    streak: 0,
    longest: 0,
    brace: false,
    landings: 0,
    surge: 0,
    pressure: 0,
    releaseWindow: false,
    perfects: 0,
    pulse: 0,
    edge: 0,
    z: sprint ? SPRINT.start : 0,
    end: sprint ? SPRINT.end : FINISH,
    time: 0,
    arrival: 0,
    x: 0,
    vx: 0,
    speed: glide ? 21 : winter ? 10 : sprint ? 57 : 0,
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

export function teamBoost(r: Race) {
  r.speed += 4;
  r.boost = Math.max(r.boost, 0.9);
  r.pulse = Math.max(r.pulse, 0.64);
  notice(r, 'Два огня · общий разгон!');
}

export function canBrace(r: Race) {
  return r.slalom && r.air > 0 && !r.brace && r.spin >= r.flips - 0.04 &&
    r.lip + r.jumpLength - r.z <= r.speed * (r.winter ? 0.8 : 0.43);
}

export function action(r: Race, effect: (id: Effect) => void) {
  if (r.phase !== 'run' || r.glide) return;
  if (r.air > 0) {
    if (canBrace(r)) {
      r.brace = true;
      return;
    }
    if (!r.brace && r.flips < 2 && r.spin >= r.flips - 0.12) {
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

export function rivalTime(r: Race) {
  return r.sprint ? (r.slalom ? sprintTime : 14.8) : kiraTime;
}

export function rival(r: Race) {
  const start = r.sprint ? SPRINT.start : 0;
  const goal = rivalTime(r);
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

// Brake the sideways motion before the target, so short swipes settle without a correction.
export function dragSteer(r: Race, target: number) {
  const offset = target - r.x;
  if (!r.glide) return clamp(offset * 0.39, -1, 1);
  return clamp((offset - r.vx * (r.air ? 0.14 : 0.09)) * 0.34, -1, 1);
}

function glideSpeed(r: Race) {
  // Rolling hills, a short rush over the lip and a gentle run into the village.
  const hill = 4 * windowAt(r.z, 1510, 1705, 65) + 5 * windowAt(r.z, 2020, 2260, 90);
  const lip = 12 * windowAt(r.z, 1750, 1960, 58);
  const home = 6 * ease(2310, 2390, r.z);
  return 25 + hill + lip - home + 7 * ease(0, 0.7, r.boost) - 6 * ease(0, 0.5, r.skid);
}

export function tick(r: Race, steer: number, effect: (id: Effect) => void) {
  if (r.phase === 'arrival') {
    r.arrival += STEP;
    if (r.arrival > (r.winter ? 2.4 : r.sprint ? 0.7 : 3.25)) r.phase = 'result';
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

  r.surge = Math.max(0, r.surge - STEP);
  r.pulse = Math.max(0, r.pulse - STEP);
  r.releaseWindow = false;
  if (bank) {
    const height = r.x * bank.side;
    if (r.lastBank !== bank.start && height > 7.5 && r.z > bank.start + 40 && r.z < bank.end - 50)
      r.bankReady = true;
    // Load the runners on the bank. Speed affects the available release time.
    const progress = (r.z - bank.start) / (bank.end - bank.start);
    if (!r.classic && r.bankReady && height > 7 && !r.air)
      r.pressure = Math.min(1, r.pressure + STEP / 0.38);
    r.releaseWindow = r.pressure >= 1 && progress >= 0.46 && progress <= 0.72;
    if (r.bankReady && height < 6.8) {
      r.bankReady = false;
      if (r.z > bank.start + 83 && r.z < bank.end - 2) {
        r.lastBank = bank.start;
        r.banksWon++;
        r.boost = Math.max(r.boost, 2);
        effect('carve');
        // Allow for time spent sliding back inwards after the release cue.
        if (r.pressure >= 1 && progress >= 0.46 && progress <= 0.86) {
          r.perfects++;
          r.pulse = 0.85;
          r.charge = Math.min(1, r.charge + 0.18);
          notice(r, 'Идеальная дуга!');
        } else notice(r, 'Чистый вираж');
      }
    }
  } else r.bankReady = false;

  if (!r.bankReady) {
    r.pressure = 0;
    r.releaseWindow = false;
  }

  const branchBonus = (r.high ? 9 : -9) * forkWidth(r.z);
  const ice = blueIce(r.z);
  const descent = windowAt(r.z, 211, 445, 83) + windowAt(r.z, 3450, 3680, 84);
  const inChannel = foxChannel(r.z,r.x) > 0.6 && !r.air;
  // The approach is unhurried. Carry momentum over the gap, then settle back
  // into the forest pace. Steering and the simulation clock stay responsive.
  const targetSpeed = r.glide ? glideSpeed(r) : r.winter
    ? 17 + 17 * windowAt(r.z, 1760, 1965, 48) + (onLine ? 2 : 0)
      + (r.boost > 0 ? 7 : 0) + (r.surge > 0 ? 3 : 0) - (r.skid > 0 ? 6 : 0)
    : 56 + 13 * descent + 9 * ice + (inChannel ? 18 : 0) +
    (onLine ? 8 : 0) +
    (r.boost > 0 ? 24 : 0) +
    (r.surge > 0 ? 12 : 0) + branchBonus + 12 * (r.pulse / 0.85) -
    (r.skid > 0 ? 23 : 0) -
    (Math.abs(r.x) > 10 ? 8 : 0);
  r.speed += r.winter
    ? clamp(targetSpeed - r.speed, -10 * STEP, 12 * STEP)
    : clamp(targetSpeed - r.speed, -36 * STEP, (r.pulse > 0 ? 49 : 26) * STEP);
  r.z += r.speed * STEP;
  if (inChannel) {
    r.foxMeters += r.z - before;
    if (!r.foundFox && r.foxMeters >= 78) {
      r.foundFox = true;
      r.charge = 1;
      r.surge = 1.1;
      r.boost = Math.max(1.7, r.boost);
      notice(r, 'За Искрой · Северный ветер!');
      effect('chain');
    }
  }

  // Assist only an approach already aimed at the opening. The player chooses the route.
  const upcoming = r.glide && !r.air && Math.abs(r.x) > 0.6 ? sprintGates[r.nextGate] : undefined;
  if (upcoming && upcoming.z - r.z < 32 && Math.abs(steer) < 0.22) {
    const target = gatePose(upcoming, r.high, r.time);
    const dx = target.x - r.x;
    if (Math.abs(dx) < target.width + 1.05) {
      steer += clamp(dx * 0.095, -0.18, 0.18) * ease(32, 8, upcoming.z - r.z);
    }
  }
  const edgePull = bank && Math.abs(steer) < 0.12 ? -bank.side * Math.max(0, r.x * bank.side - 1) * 1.9 : 0;
  // The sled turns before its sideways momentum catches up. Counter-steering bites faster.
  const reversing = steer * r.vx < 0;
  r.edge = r.classic ? steer : mix(r.edge, steer, STEP * (reversing ? 26 : 19));
  if (r.time >= r.turnUntil || r.air || r.skid > 0) r.turnDir = 0;
  const catching = r.turnDir * steer > 0.55;
  const grip = catching ? mix(15, 10, ice) : r.classic ? 10 : mix(reversing ? 13 : 8.4, reversing ? 8 : 4.6, ice);
  r.vx = mix(r.vx, r.edge * (r.air ? 13 : 19) + edgePull, STEP * (r.air ? 5 : grip));
  r.x += r.vx * STEP;
  // Reward actual sideways travel, never a tap or passive slide.
  if (catching && (r.x - r.turnX) * r.turnDir >= 1.5 && r.vx * r.turnDir > 6) {
    r.turnDir = 0;
    r.turns++;
    r.speed += 6;
    r.boost = Math.max(r.boost, 0.75);
    r.pulse = 0.65;
    notice(r, 'Перекладка!');
    effect('carve');
  }
  // Funnel both sides through the centre of the finish arch and into the reunion.
  if ((!r.sprint || r.winter) && r.z > r.end - 62) {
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
      r.brace = false;
      r.air = STEP;
      r.spin = 0;
      r.flips = 0;
      effect('jump');
    }
  }
  if (r.air) {
    r.air += STEP;
    if (r.glide && r.high && canBrace(r)) r.brace = true;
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
        if (r.brace) {
          r.landings++;
          r.surge = 0.85;
          r.boost = Math.max(r.boost, 1.1);
          notice(r, 'Мягкая посадка!');
          effect('bridge');
        } else effect(r.high ? 'bridge' : 'land');
        r.brace = false;
      }
    }
  }
  const gate = (r.sprint ? sprintGates : gates)[r.nextGate];
  if (r.slalom && gate && before < gate.z && r.z >= gate.z) {
    r.nextGate++;
    const target = gatePose(gate, r.high, r.time);
    if (Math.abs(r.x - target.x) <= target.width) {
      r.gatesHit++;
      if (r.glide) r.boost = Math.max(r.boost, 1.35);
      if (r.winter) notice(r, `Огонёк зажжён · ${r.gatesHit} из 4`);
      if (r.links && !r.air && !r.skid) {
        r.turnDir = exitDirection(gate.z, r.high, r.sprint);
        r.turnX = r.x;
        r.turnUntil = r.time + 0.95;
      }
      r.streak++;
      r.longest = Math.max(r.longest, r.streak);
      r.charge = Math.min(1, r.charge + 0.12);
      if (r.streak % 3 === 0) {
        r.surge = 1.35;
        r.boost = Math.max(r.boost, 1.65);
        if (!r.winter) notice(r, 'Северный ветер!');
        effect('chain');
      } else {
        r.speed += 5;
        effect('gate');
      }
    } else {
      r.streak = 0;
      if (r.winter && r.nextGate < sprintGates.length) notice(r, 'Впереди ещё есть огоньки');
    }
  }
  if (!r.winter) lights.forEach((z, i) => {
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

export function hint(r: Race, experiment = false) {
  if (r.glide) {
    if (r.z < 1530) return 'Веди пальцем за Искрой';
    if (r.z >= 1700 && r.z < 1780) return 'Лес слева · мост справа';
    return '';
  }
  if (r.winter) {
    if (canBrace(r)) return 'Жми «Посадка»!';
    if (r.bankReady && r.releaseWindow && r.z > 1612) return 'Отпусти палец!';
    if (r.time < r.noticeUntil) return r.notice;
    if (r.z < 1550) return 'За Искрой · веди пальцем';
    if (r.z < 1612) return 'Между фонарями справа';
    if (r.z >= 1700 && r.z < FORK.lip) return 'Лес слева · мост справа';
    if (r.air && !r.brace && !r.flips) return r.z < FORK.decision ? 'Держись справа' : '';
    const gate = sprintGates[r.nextGate];
    if (gate && gate.z - r.z < 72 && !r.air) {
      const dx = gatePose(gate, r.high, r.time).x - r.x;
      return Math.abs(dx) < 1.3 ? 'Держи курс' : dx < 0 ? 'К фонарям справа' : 'К фонарям слева';
    }
    if (r.z > 2330) return 'Мира встречает тебя у ёлки';
    return '';
  }
  if (experiment && r.sprint && r.z < FORK.lip) {
    // Keep the fork visible even when a perfect release triggers a notice.
    if (r.z >= 1660) return 'Объезд слева · мост справа';
    if (r.banksWon) return 'Разгон на выходе!';
    if (r.bankReady) return r.releaseWindow || r.z >= 1640 ? 'Отпусти палец!' : 'Держи дугу';
    return r.z < 1630 ? 'На правый борт' : 'Объезд слева · мост справа';
  }
  if (canBrace(r)) return 'Жми «Посадка»!';
  if (r.air && r.brace) return '';
  if (r.turnDir) return r.turnDir > 0 ? '← Резко влево' : 'Резко вправо →';
  if (r.slalom && r.surge > 0 && r.time < r.noticeUntil) return r.notice;
  const bank = bankAt(r.z);
  if (r.pulse > 0) return r.notice;
  if (!r.classic && r.bankReady) {
    if (r.releaseWindow) return 'Отпусти палец!';
    return bank && r.z > bank.start + 0.72 * (bank.end - bank.start) ? 'Вернись к центру' : 'Держи дугу';
  }
  if (r.z > 730 && r.z < 838 && !r.foundFox) return 'Искра справа · трамплин слева';
  if (r.z > 2350 && r.z < 2430 && !r.sprint) return 'На льду поворачивай раньше';
  if (r.z >= 1690 && r.z < 1810) return 'Слева объезд · справа мост';
  if (r.time < r.noticeUntil) return r.notice;
  if (r.z < 145 || (r.sprint && r.z < 1520)) return 'Веди пальцем влево и вправо';
  if (r.z > 158 && r.z < 245) return 'След на снегу заряжает фонарь';
  if (r.air && !r.flips && r.z < 400) return 'В воздухе нажми «Сальто»';
  if (bank && r.z < bank.end - 40) {
    if (r.bankReady) return r.z > bank.start + 94 ? 'Отпусти палец' : 'Удерживай линию';
    if (r.z < bank.start + 92) return bank.side < 0 ? 'На правый борт' : 'На левый борт';
  }

  if (r.z >= 1810 && r.z < 1890 && r.air) return 'Держись справа';
  if (r.z >= 1910 && r.z < 2050) return r.high ? 'Лисий мост' : 'Нижняя тропа';
  return '';
}
