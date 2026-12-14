import { bankAt, clamp, FORK, guide, STEP } from './course';
import { newRace, tick, type Effect } from './race';

const marked = (start: number) => start === 540 || start === 1010 || start === 3170;

export function newOrder() {
  return {
    race: newRace(false, false, false), energy: 0, integrity: 100,
    ice: false, mill: false, arch: false, loop: false, lit: false,
    rope: false, swung: false, paid: new Set<number>(), frame: 0,
    message: '', until: 0,
  };
}
export type Order = ReturnType<typeof newOrder>;

export function target(o: Order) {
  const { z, speed, air, lip } = o.race;
  const near = (point: number) => z < point && point - z <= speed * 2;
  if (!o.ice && near(890)) return 'ice';
  if (near(1150)) return 'pine';
  if (!o.mill && near(1380)) return 'mill';
  if (near(FORK.lip)) return 'ring';
  if (air && lip === FORK.lip && o.swung && !o.arch && z < FORK.decision) return 'arch';
  return null;
}

function tell(o: Order, text: string) {
  o.message = text;
  o.until = o.race.time + 1.5;
}

export function advance(o: Order, steer: number, held: boolean,
  pressed: ReturnType<typeof target>, effect: (id: Effect) => void) {
  const r = o.race;
  if (r.phase !== 'run') return tick(r, 0, effect);
  o.frame++;
  const t = target(o);
  if (pressed && pressed === t) {
    if (t === 'pine' || t === 'ring') o.rope = true;
    else if (o.energy >= 30) {
      o.energy -= 30;
      o[t] = true;
      effect('boost');
      tell(o, t === 'ice' ? 'Лёд готов!' : t === 'mill' ? 'Завал разбит' : 'Арка открыта!');
    }
  }
  if (!held || (t !== 'pine' && t !== 'ring')) o.rope = false;
  if (o.rope) {
    const aim = t === 'pine' ? 9 : guide(FORK.lip);
    steer = clamp((aim - r.x) * .45 + steer * .25, -1, 1);
  }
  const before = r.z;
  const bank = bankAt(before);
  const won = r.banksWon;
  tick(r, steer, effect, o);
  if (bank && marked(bank.start) && r.banksWon > won && !o.paid.has(bank.start)) {
    o.paid.add(bank.start);
    const gain = bank.start === 540 ? 60 : 30;
    o.energy = Math.min(100, o.energy + gain);
    tell(o, 'Чистая дуга · +' + gain);
  }
  const crossed = (z: number) => before < z && r.z >= z;
  if (crossed(1150)) o.rope = false;
  if (crossed(890) && !o.ice) {
    r.skid = .9;
    tell(o, 'Через брод');
  }
  if (crossed(1380)) {
    if (r.x < 0 && o.mill) {
      r.boost = 2;
      tell(o, 'Короткий путь');
    } else {
      r.skid = r.x < 0 ? 1.8 : .7;
      if (r.x < 0) o.integrity -= 15;
      tell(o, 'Лесная дорога');
    }
  }
  if (crossed(FORK.lip)) {
    o.swung = o.rope && !!r.air;
    o.rope = false;
  }
  if (crossed(FORK.decision) && !r.high) tell(o, 'Нижняя полка');
  if (crossed(r.end)) {
    if (o.energy < 30 && !o.loop) {
      o.loop = true;
      r.z = r.end - 155;
      r.phase = 'run';
      tell(o, 'Петля подзарядки');
    } else {
      if (o.loop) o.energy = 30;
      o.energy -= 30;
      o.lit = true;
    }
  }
}

export function cue(o: Order) {
  const r = o.race;
  if (o.loop) return 'Петля · искра на финише';
  if (r.releaseWindow && bankAt(r.z) && marked(bankAt(r.z)!.start)) return 'Отпусти палец!';
  if (o.rope) return 'Держи трос до выхода';
  const t = target(o);
  if (t === 'pine') return 'Держи трос у сосны';
  if (t === 'ice') return o.energy ? 'Заморозь ручей · рампа слева' : 'Брод · держи центр';
  if (t === 'mill') return 'Слева бесплатно · справа за 30';
  if (t === 'ring') return 'Держи трос · на мост вправо';
  if (t === 'arch') return 'Открой арку в полёте!';
  if (o.until > r.time) return o.message;
  const bank = bankAt(r.z + 38);
  if (bank && marked(bank.start) && !o.paid.has(bank.start))
    return r.releaseWindow ? 'Отпусти палец!' : bank.side > 0 ? 'Дуга влево ←' : 'Дуга вправо →';
  return r.z < 450 ? 'Веди пальцем по снегу' : 'Оставь 30 для маяка';
}
