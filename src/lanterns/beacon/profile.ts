import { signalLayout } from './signals';
import { hazardLayout } from './hazards';
import { banks, clamp, ease, FINISH, FORK, guide, jumps, MILL_RAMP, mix, windowAt } from '../course';

export type Variant = 'standard' | 'long';
export const COST = 30;

// All authored scenery uses survey marks on the original course. Race.z is
// always travelled metres. Extra distance is inserted BETWEEN action windows.
const extensions = [
  [1210, 1320, 350], [1470, 1520, 165], [1720, 1786, 215],
  [2250, 2340, 340], [2540, 2700, 150], [2910, 3005, 135],
  [3390, 3520, 165], [3670, 3750, 100],
];

// A constant distance scale would break the camera tangent at each join.
// Integrate a short linear change of speed at both ends. This keeps both
// directions of the mapping exact, monotone and C1 at authored stations.
const inserts = extensions.map(([a,b,extra]) => {
  const span=b-a, total=span+extra, shoulder=Math.min(.35*span,.18*total);
  const rate=(span-shoulder)/(total-shoulder);
  const bend=(1-rate)/(2*shoulder);
  const edge=shoulder*(1+rate)/2;
  const forward=(s:number)=>s-bend*s*s;
  const inverse=(u:number)=>2*u/(1+Math.sqrt(1-4*bend*u));
  function survey(s:number){
    if(s<shoulder) return forward(s);
    if(s>total-shoulder) return span-forward(total-s);
    return edge+rate*(s-shoulder);
  }
  function at(u:number){
    if(u<edge) return inverse(u);
    if(u>span-edge) return total-inverse(span-u);
    return shoulder+(u-edge)/rate;
  }
  return {a,b,extra,total,survey,at};
});

function createRoute(variant: Variant) {
  function at(mark: number) {
    if (variant === 'standard') return mark;
    let z = mark;
    for (const segment of inserts) {
      if(mark<=segment.a) break;
      if(mark<segment.b) return z+segment.at(mark-segment.a)-(mark-segment.a);
      z+=segment.extra;
    }
    return z;
  }
  function survey(z: number) {
    if (variant === 'standard') return z;
    let mark = z;
    for (const segment of inserts) {
      if (mark <= segment.a) break;
      if (mark < segment.a + segment.total) return segment.a+segment.survey(mark-segment.a);
      mark -= segment.extra;
    }
    return mark;
  }

  const chapters = [
    ['Первый след', 0], ['Водяная мельница', 540], ['Старая сосна', 1010],
    ['Лесопилка', 1210], ['Лисий каньон', 1720], ['Водопад', 2250],
    ['Синий грот', 2340], ['Снежная волна', 2750], ['Причал', 3170], ['Маяк', 3750],
  ] as const;
  const end = at(FINISH);
  const bends = banks.map(b => ({
    start: at(b.start), end: at(b.end), side: b.side,
    reward: b.start === 540 ? COST * 2 : b.start === 1010 || b.start === 3170 ? COST : 0,
  }));
  const bank = (z: number) => bends.find(b => z >= b.start && z < b.end);
  const fork = { lip: at(FORK.lip), decision: at(FORK.decision), deck: at(FORK.deck), arch: at(FORK.deck+36), merge: at(FORK.merge) };
  const mill = { lip: MILL_RAMP, start: MILL_RAMP-66, wheel: MILL_RAMP-18, landing: MILL_RAMP+92 };
  const yard = { gate: at(1380), split: at(1380)-24, merge: at(1520) };
  const pine = at(1150);
  const quay = { crest:at(3540), bell:at(3593), foot:at(3620), pier:at(3667), last:at(3780) };
  const ramps = jumps.map(at);
  const hazards=hazardLayout(at,variant==='long');
  const signals=signalLayout(at,variant==='long');
  const stages = chapters.map(([name,mark],i) => ({
    name, start: at(mark), end: i+1 === chapters.length ? end : at(chapters[i+1][1]),
  }));
  function line(z:number) {
    if (z >= mill.start-38 && z <= mill.landing) {
      const curve = ease(mill.start-38,mill.start,z)* (1-ease(mill.lip,mill.landing,z));
      return mix(guide(z), iceLine(z), curve);
    }
    const b = bank(z);
    if (b) return b.side * 9 * windowAt(z,b.start,b.end,85);
    if (z >= bends[1].end && z < yard.merge) return -5.3*windowAt(z,yard.split-96,yard.merge,82);
    if (z >= bends[2].end && z < fork.merge+65) return -6.5*windowAt(z,fork.lip-90,fork.merge+65,65);
    if (z >= fork.merge+65 && z < at(2650))
      return 4*windowAt(z,fork.merge+65,at(2650),140);
    return guide(survey(z));
  }
  // The traces in the snow and the clean-line speed bonus must describe
  // the same route when a player saves a charge and takes the lower road.
  function runnerLine(z:number, upper:boolean, high:boolean) {
    if (!upper && z>=bends[1].end && z<yard.merge) return -line(z);
    if (!high && z>=fork.decision && z<fork.merge+65) {
      return mix(line(z),3.6*windowAt(z,fork.decision,fork.merge,90),ease(fork.decision,fork.deck+15,z));
    }
    return line(z);
  }
  return {variant, at, survey, end, stages, bends, bank, fork, mill, pine, yard, quay, line, runnerLine, ramps, hazards, signals,
    extensions: variant==='long' ? extensions.map(([a,b])=>[at(a),at(b)]) : []};
}

export const routes = {standard: createRoute('standard'), long: createRoute('long')};
export type Route = typeof routes.standard;
export const mill = routes.standard.mill;
export const iceWidth = 3.65;
export const iceDuration = .54;
export function iceLine(z:number) {
  return .35 + 5.2 * ease(mill.start, mill.lip-24, z) - 1.55 * ease(mill.lip-25,mill.lip,z);
}
export function freezeFront(elapsed:number) {
  return mill.start + (mill.lip-mill.start)*clamp(elapsed/iceDuration,0,1);
}
export function iceRise(z:number) {
  return .48*ease(mill.start,mill.start+21,z) + 3.2*clamp((z-mill.lip+28)/28,0,1)**2;
}
