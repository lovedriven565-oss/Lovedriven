import { clamp, ease, mix, roadY, STEP } from './course';
import { riderY } from './flight';
import type { Effect, Race } from './race';

export type PlaygroundStand = 'train' | 'pursuit' | 'avalanche' | 'finale';

export interface PlaygroundMode {
  enabled: boolean;
  train: boolean;
  pursuit: boolean;
  avalanche: boolean;
  finale: boolean;
  startZ: number;
  quickStand: PlaygroundStand;
}

export const PLAYGROUND_STANDS = {
  train: { start: 0, end: 2250, label: 'A · Паровозик из санок', quick: 0 },
  pursuit: { start: 2250, end: 2920, label: 'B · Преследователь', quick: 2180 },
  avalanche: { start: 2920, end: 3420, label: 'C · Лавина', quick: 2860 },
  finale: { start: 3420, end: 3900, label: 'D · Световая дорога', quick: 3310 },
} as const;

export const DISABLED_PLAYGROUND_MODE: PlaygroundMode = {
  enabled: false,
  train: false,
  pursuit: false,
  avalanche: false,
  finale: false,
  startZ: 0,
  quickStand: 'train',
};

export function playgroundModeFromQuery(query: URLSearchParams): PlaygroundMode {
  const raw = query.get('mechanics')?.toLowerCase() ?? '';
  const standQuery = query.get('stand')?.toLowerCase() ?? '';
  if (!raw && !standQuery) return DISABLED_PLAYGROUND_MODE;

  const requested = raw || 'playground';
  const parts = new Set(requested.split(',').map((part) => part.trim()).filter(Boolean));
  const all = parts.has('playground') || parts.has('all');
  const train = all || parts.has('train') || parts.has('a');
  const pursuit = all || parts.has('pursuit') || parts.has('pursuer') || parts.has('b');
  const avalanche = all || parts.has('avalanche') || parts.has('c');
  const finale = all || parts.has('finale') || parts.has('light') || parts.has('d');
  if (!train && !pursuit && !avalanche && !finale) return DISABLED_PLAYGROUND_MODE;

  const standMap: Record<string, PlaygroundStand> = {
    a: 'train',
    train: 'train',
    b: 'pursuit',
    pursuit: 'pursuit',
    pursuer: 'pursuit',
    c: 'avalanche',
    avalanche: 'avalanche',
    d: 'finale',
    finale: 'finale',
    light: 'finale',
  };
  const quickStand = standMap[standQuery] ??
    (train ? 'train' : pursuit ? 'pursuit' : avalanche ? 'avalanche' : 'finale');

  return {
    enabled: true,
    train,
    pursuit,
    avalanche,
    finale,
    startZ: PLAYGROUND_STANDS[quickStand].quick,
    quickStand,
  };
}

type PlaygroundEventType =
  | 'pickup'
  | 'missed_pickup'
  | 'drop'
  | 'decision'
  | 'trap'
  | 'catch'
  | 'warning'
  | 'success'
  | 'finish'
  | 'finale';

interface PlaygroundEvent {
  z: number;
  type: PlaygroundEventType;
  text: string;
}

interface PathSample {
  z: number;
  x: number;
  y: number;
  vx: number;
  high: boolean;
  air: boolean;
}

interface TrainPassenger {
  id: number;
  z: number;
  x: number;
  risky: boolean;
  taken: boolean;
  missed: boolean;
}

interface TrainLink {
  id: number;
  z: number;
  x: number;
  y: number;
  high: boolean;
  air: boolean;
  swing: number;
  edgeTime: number;
  lost: boolean;
  retired: boolean;
  lostAge: number;
  reason: string;
}

interface TrainState {
  passengers: TrainPassenger[];
  chain: TrainLink[];
  lostLinks: TrainLink[];
  history: PathSample[];
  nextLinkId: number;
  pickups: number;
  missed: number;
  losses: number;
  maxChain: number;
  tailRisk: number;
  completed: boolean;
  result: string;
  playerHazards: Set<number>;
}

interface IcePatch {
  id: number;
  start: number;
  end: number;
  x: number;
  halfWidth: number;
  playerInside: boolean;
  pursuerSprung: boolean;
}

interface PursuitState {
  started: boolean;
  finished: boolean;
  distance: number;
  pursuerZ: number;
  pursuerX: number;
  threat: number;
  catches: number;
  catchCooldown: number;
  dangerCooldown: number;
  lastGatesHit: number;
  lastPerfects: number;
  lastLandings: number;
  lastSkid: number;
  patches: IcePatch[];
  barricadeRead: '' | 'hit' | 'near' | 'wide';
  lureArmed: boolean;
  barricadeSprung: boolean;
  result: string;
}

interface AvalancheState {
  started: boolean;
  finished: boolean;
  distance: number;
  threat: number;
  whiteouts: number;
  warningCooldown: number;
  lastGatesHit: number;
  lastPerfects: number;
  lastLandings: number;
  lastSkid: number;
  result: string;
}

interface FinaleLantern {
  id: number;
  z: number;
  x: number;
  hit: boolean;
  missed: boolean;
}

interface FinaleState {
  lanterns: FinaleLantern[];
  hits: number;
  unlocked: boolean;
  unlockAnnounced: boolean;
  gliding: boolean;
  glideUsed: boolean;
  glideEnded: boolean;
  finished: boolean;
  result: string;
}

export interface PlaygroundState {
  mode: PlaygroundMode;
  activeStand: PlaygroundStand | null;
  threat: number;
  events: PlaygroundEvent[];
  train: TrainState | null;
  pursuit: PursuitState | null;
  avalanche: AvalancheState | null;
  finale: FinaleState | null;
}

export const TRAIN_PASSENGERS = [
  { z: 285, x: -1.5, risky: false },
  { z: 505, x: 4.7, risky: false },
  { z: 720, x: -7.1, risky: false },
  { z: 1065, x: 7.2, risky: false },
  { z: 1345, x: -4.8, risky: false },
  { z: 1745, x: -7.1, risky: true },
] as const;

export const TRAIN_HAZARDS = [
  { z: 620, x: -10.05, radius: 0.9 },
  { z: 760, x: -4.55, radius: 0.9 },
  { z: 990, x: 9.65, radius: 0.95 },
  { z: 1190, x: 3.15, radius: 0.9 },
  { z: 1580, x: -10.05, radius: 0.9 },
] as const;

export const PURSUIT_ICE_PATCHES = [
  { start: 2380, end: 2470, x: -2.1, halfWidth: 2.8 },
  { start: 2565, end: 2655, x: 3.1, halfWidth: 2.55 },
] as const;

export const PURSUIT_BARRICADE = { z: 2835, x: 0.4, halfWidth: 2.7 } as const;

export const FINALE_LANTERNS = [
  { z: 3435, x: 6.4 },
  { z: 3490, x: 4.1 },
  { z: 3548, x: 2.0 },
] as const;

export const FINALE_LIP = 3570;
export const FINALE_GLIDE_END = 3830;

export function lightRoadX(z: number) {
  if (z < 3650) return mix(1.9, 0.1, ease(FINALE_LIP, 3650, z));
  if (z < 3740) return mix(0.1, -3.55, ease(3650, 3740, z));
  return mix(-3.55, 0.8, ease(3740, FINALE_GLIDE_END, z));
}

export function createPlaygroundState(mode: PlaygroundMode, startZ: number): PlaygroundState | null {
  if (!mode.enabled) return null;
  const train = mode.train
    ? {
        passengers: TRAIN_PASSENGERS.map((passenger, id) => ({
          ...passenger,
          id,
          taken: false,
          missed: passenger.z < startZ - 8,
        })),
        chain: [],
        lostLinks: [],
        history: [],
        nextLinkId: 0,
        pickups: 0,
        missed: 0,
        losses: 0,
        maxChain: 0,
        tailRisk: 0,
        completed: false,
        result: '',
        playerHazards: new Set<number>(),
      }
    : null;
  const pursuitStarted = startZ >= PLAYGROUND_STANDS.pursuit.start - 8;
  const pursuit = mode.pursuit
    ? {
        started: pursuitStarted,
        finished: false,
        distance: 38,
        pursuerZ: startZ - 38,
        pursuerX: 0,
        threat: 0,
        catches: 0,
        catchCooldown: 0,
        dangerCooldown: 0,
        lastGatesHit: 0,
        lastPerfects: 0,
        lastLandings: 0,
        lastSkid: 0,
        patches: PURSUIT_ICE_PATCHES.map((patch, id) => ({
          ...patch,
          id,
          playerInside: false,
          pursuerSprung: patch.end < startZ,
        })),
        barricadeRead: '' as const,
        lureArmed: false,
        barricadeSprung: PURSUIT_BARRICADE.z < startZ,
        result: '',
      }
    : null;
  const avalancheStarted = startZ >= PLAYGROUND_STANDS.avalanche.start - 8;
  const avalanche = mode.avalanche
    ? {
        started: avalancheStarted,
        finished: false,
        distance: 30,
        threat: 0,
        whiteouts: 0,
        warningCooldown: 0,
        lastGatesHit: 0,
        lastPerfects: 0,
        lastLandings: 0,
        lastSkid: 0,
        result: '',
      }
    : null;
  const finale = mode.finale
    ? {
        lanterns: FINALE_LANTERNS.map((lantern, id) => ({
          ...lantern,
          id,
          hit: false,
          missed: lantern.z < startZ - 8,
        })),
        hits: 0,
        unlocked: false,
        unlockAnnounced: false,
        gliding: false,
        glideUsed: false,
        glideEnded: false,
        finished: false,
        result: '',
      }
    : null;

  return {
    mode,
    activeStand: null,
    threat: 0,
    events: [],
    train,
    pursuit,
    avalanche,
    finale,
  };
}

function pushEvent(r: Race, type: PlaygroundEventType, text: string) {
  const playground = r.playground;
  if (!playground) return;
  if (playground.events[0]?.text !== text) {
    playground.events.unshift({ z: r.z, type, text });
    playground.events.length = Math.min(playground.events.length, 8);
  }
}

function say(r: Race, text: string, duration = 1.65) {
  r.notice = text;
  r.noticeUntil = r.time + duration;
}

function activeStandFor(r: Race): PlaygroundStand | null {
  const playground = r.playground;
  if (!playground) return null;
  const z = r.z;
  if (playground.mode.train && z < PLAYGROUND_STANDS.train.end) return 'train';
  if (playground.mode.pursuit && z >= 2200 && z < PLAYGROUND_STANDS.pursuit.end) return 'pursuit';
  if (playground.mode.avalanche && z >= PLAYGROUND_STANDS.avalanche.start - 30 && z < PLAYGROUND_STANDS.avalanche.end) return 'avalanche';
  if (playground.mode.finale && z >= PLAYGROUND_STANDS.finale.start) return 'finale';
  if (playground.mode.finale && z >= PLAYGROUND_STANDS.finale.start - 70) return 'finale';
  return null;
}

function samplePath(history: PathSample[], z: number): PathSample | null {
  if (!history.length) return null;
  if (z <= history[0].z) return history[0];
  const last = history[history.length - 1];
  if (z >= last.z) return last;
  let lo = 0;
  let hi = history.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (history[mid].z <= z) lo = mid;
    else hi = mid;
  }
  const a = history[lo];
  const b = history[hi];
  const t = clamp((z - a.z) / Math.max(0.001, b.z - a.z), 0, 1);
  return {
    z,
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    vx: mix(a.vx, b.vx, t),
    high: t < 0.5 ? a.high : b.high,
    air: t < 0.5 ? a.air : b.air,
  };
}

function detachLink(r: Race, train: TrainState, index: number, reason: string, effect: (id: Effect) => void) {
  const [link] = train.chain.splice(index, 1);
  if (!link) return;
  link.lost = true;
  link.reason = reason;
  link.lostAge = 0;
  train.lostLinks.push(link);
  train.losses++;
  train.tailRisk = Math.max(train.tailRisk, 0.85);
  pushEvent(r, 'drop', reason);
  say(r, reason);
  effect('drop');
}

function updateTrain(r: Race, before: number, effect: (id: Effect) => void) {
  const train = r.playground?.train;
  if (!train) return;

  train.history.push({ z: r.z, x: r.x, y: riderY(r), vx: r.vx, high: r.high, air: !!r.air });
  if (train.history.length > 900) train.history.splice(0, train.history.length - 900);

  for (const passenger of train.passengers) {
    if (passenger.taken || passenger.missed) continue;
    const dz = r.z - passenger.z;
    const dx = r.x - passenger.x;
    if (Math.abs(dz) < 2.2 && Math.hypot(dx, dz) < 2.15 && train.chain.length < 6) {
      passenger.taken = true;
      train.pickups++;
      const id = train.nextLinkId++;
      const sample = samplePath(train.history, r.z - 2.55) ?? train.history[train.history.length - 1];
      train.chain.push({
        id,
        z: sample?.z ?? r.z,
        x: sample?.x ?? r.x,
        y: sample?.y ?? riderY(r),
        high: sample?.high ?? r.high,
        air: sample?.air ?? !!r.air,
        swing: 0,
        edgeTime: 0,
        lost: false,
        retired: false,
        lostAge: 0,
        reason: '',
      });
      train.maxChain = Math.max(train.maxChain, train.chain.length);
      const text = passenger.risky
        ? 'Рискованный попутчик сел · хвост длиннее'
        : `Попутчик сел · цепочка ${train.chain.length}`;
      pushEvent(r, 'pickup', text);
      say(r, text);
      effect('pickup');
    } else if (r.z > passenger.z + 9) {
      passenger.missed = true;
      train.missed++;
      pushEvent(r, 'missed_pickup', passenger.risky ? 'Рискованный попутчик остался у моста' : 'Попутчик пропущен');
    }
  }

  train.tailRisk = Math.max(0, train.tailRisk - STEP * 1.8);
  const spacing = 2.55;
  for (let i = 0; i < train.chain.length; i++) {
    const link = train.chain[i];
    const previousZ = link.z;
    link.z = r.z - spacing * (i + 1);
    const sample = samplePath(train.history, link.z);
    if (sample) {
      const desiredSwing = clamp(-sample.vx * (0.034 + i * 0.012), -1.28, 1.28);
      link.swing = mix(link.swing, desiredSwing, STEP * (5.2 - Math.min(2.4, i * 0.35)));
      link.x = sample.x + link.swing;
      link.high = sample.high;
      link.air = sample.air;
      link.y = sample.air ? sample.y : roadY(link.z, link.x, link.high);
    }

    if (!link.air && link.high && link.z > 1910 && link.z < 2250) {
      const outside = Math.max(-9.78 - link.x, link.x + 2.68, 0);
      if (outside > 0) {
        link.edgeTime += STEP * (1 + outside * 2.5);
        train.tailRisk = Math.max(train.tailRisk, clamp(0.45 + outside * 0.34, 0, 1));
      } else {
        link.edgeTime = Math.max(0, link.edgeTime - STEP * 1.7);
        const nearEdge = Math.max(-9.05 - link.x, link.x + 4.05, 0);
        train.tailRisk = Math.max(train.tailRisk, clamp(nearEdge * 0.7, 0, 0.68));
      }
      if (link.edgeTime > 0.5) {
        detachLink(r, train, i, 'Звено соскользнуло с узкого моста', effect);
        i--;
        continue;
      }
    } else {
      link.edgeTime = Math.max(0, link.edgeTime - STEP * 2);
    }

    for (const hazard of TRAIN_HAZARDS) {
      if (previousZ < hazard.z && link.z >= hazard.z && Math.abs(link.x - hazard.x) < hazard.radius) {
        detachLink(r, train, i, 'Хвост задел снежный валун', effect);
        i--;
        break;
      }
    }
  }

  for (const [hazardIndex, hazard] of TRAIN_HAZARDS.entries()) {
    if (!train.playerHazards.has(hazardIndex) && before < hazard.z && r.z >= hazard.z && Math.abs(r.x - hazard.x) < hazard.radius * 0.82) {
      train.playerHazards.add(hazardIndex);
      r.skid = Math.max(r.skid, 0.55);
      r.speed = Math.max(24, r.speed - 3.5);
      pushEvent(r, 'drop', 'Передние сани задели валун');
      say(r, 'Передние сани задели валун');
      effect('drop');
    }
  }

  for (const link of train.lostLinks) {
    link.lostAge += STEP;
    if (!link.retired) link.z += Math.max(0, 18 - link.lostAge * 11) * STEP;
    link.y = roadY(link.z, link.x, link.high);
  }
  if (train.lostLinks.length > 10) train.lostLinks.splice(0, train.lostLinks.length - 10);

  if (!train.completed && before < PLAYGROUND_STANDS.train.end && r.z >= PLAYGROUND_STANDS.train.end) {
    train.completed = true;
    train.result = train.maxChain >= 5
      ? `Отличная цепочка · максимум ${train.maxChain}, потеряно ${train.losses}`
      : train.maxChain >= 3
        ? `Цепочка собрана · максимум ${train.maxChain}, потеряно ${train.losses}`
        : `Мало попутчиков · максимум ${train.maxChain}`;
    pushEvent(r, 'finish', train.result);
    say(r, train.result, 2.2);
    effect('finish');
  }

  if (train.completed && train.chain.length && r.z > PLAYGROUND_STANDS.train.end + 45) {
    for (const link of train.chain) {
      link.retired = true;
      link.lost = true;
      link.reason = 'Попутчик сошёл у лесного приюта';
      link.lostAge = 0;
      train.lostLinks.push(link);
    }
    train.chain.length = 0;
    pushEvent(r, 'finish', 'Попутчики сошли у лесного приюта');
  }
}

function inPatch(z: number, x: number, patch: { start: number; end: number; x: number; halfWidth: number }) {
  return z >= patch.start && z <= patch.end && Math.abs(x - patch.x) <= patch.halfWidth;
}

function updatePursuit(r: Race, before: number, effect: (id: Effect) => void) {
  const pursuit = r.playground?.pursuit;
  if (!pursuit) return;
  const stand = PLAYGROUND_STANDS.pursuit;
  if (!pursuit.started && before < stand.start && r.z >= stand.start) {
    pursuit.started = true;
    pursuit.pursuerX = r.x;
    pursuit.lastGatesHit = r.gatesHit;
    pursuit.lastPerfects = r.perfects;
    pursuit.lastLandings = r.landings;
    pursuit.lastSkid = r.skid;
    pushEvent(r, 'warning', 'Ледяной преследователь вышел на трассу');
    say(r, 'Слышишь лёд? Он идёт следом', 2);
    effect('danger');
  }
  if (!pursuit.started || pursuit.finished) return;

  pursuit.catchCooldown = Math.max(0, pursuit.catchCooldown - STEP);
  pursuit.dangerCooldown = Math.max(0, pursuit.dangerCooldown - STEP);
  const progress = ease(stand.start, stand.end, r.z);
  const speedHelp = clamp((r.speed - 39) * 0.13, -0.75, 1.0);
  const closing = 1.05 + progress * 0.75;
  pursuit.distance = clamp(pursuit.distance + (speedHelp - closing) * STEP, 0, 90);
  pursuit.pursuerX = mix(pursuit.pursuerX, r.x, STEP * 1.45);
  const previousPursuerZ = pursuit.pursuerZ;
  pursuit.pursuerZ = r.z - pursuit.distance;

  const gateDelta = r.gatesHit - pursuit.lastGatesHit;
  if (gateDelta > 0) {
    pursuit.distance = clamp(pursuit.distance + 4 * gateDelta, 0, 90);
    pursuit.lastGatesHit = r.gatesHit;
    pushEvent(r, 'success', 'Чистые ворота · отрыв увеличен');
  }
  const perfectDelta = r.perfects - pursuit.lastPerfects;
  if (perfectDelta > 0) {
    pursuit.distance = clamp(pursuit.distance + 6 * perfectDelta, 0, 90);
    pursuit.lastPerfects = r.perfects;
    pushEvent(r, 'success', 'Идеальная дуга · преследователь отстал');
  }
  const landingDelta = r.landings - pursuit.lastLandings;
  if (landingDelta > 0) {
    pursuit.distance = clamp(pursuit.distance + 3.5 * landingDelta, 0, 90);
    pursuit.lastLandings = r.landings;
  }
  if (r.skid > 0.5 && pursuit.lastSkid <= 0.5) {
    pursuit.distance = Math.max(0, pursuit.distance - 6.5);
    pushEvent(r, 'warning', 'Ошибка · преследователь ближе');
  }
  pursuit.lastSkid = r.skid;

  for (const patch of pursuit.patches) {
    const inside = inPatch(r.z, r.x, patch);
    if (inside && !patch.playerInside) {
      pushEvent(r, 'decision', 'Тонкий лёд · рискни ради отрыва');
      say(r, 'Тонкий лёд тянет полозья');
      effect('trap');
    }
    patch.playerInside = inside;
    if (!patch.pursuerSprung && inPatch(pursuit.pursuerZ, pursuit.pursuerX, patch)) {
      patch.pursuerSprung = true;
      pursuit.distance = clamp(pursuit.distance + 9, 0, 90);
      pursuit.pursuerZ = r.z - pursuit.distance;
      pushEvent(r, 'trap', 'Лёд проломился под преследователем');
      say(r, 'Лёд проломился под ним!');
      effect('trap');
    }
  }

  if (!pursuit.barricadeRead && before < PURSUIT_BARRICADE.z && r.z >= PURSUIT_BARRICADE.z) {
    const dx = Math.abs(r.x - PURSUIT_BARRICADE.x);
    pursuit.barricadeRead = dx < PURSUIT_BARRICADE.halfWidth ? 'hit' : dx < PURSUIT_BARRICADE.halfWidth + 1.65 ? 'near' : 'wide';
    if (pursuit.barricadeRead === 'hit') {
      r.skid = Math.max(r.skid, 0.78);
      r.speed = Math.max(24, r.speed - 6);
      pursuit.distance = Math.max(0, pursuit.distance - 8);
      pushEvent(r, 'drop', 'Ты ударил завал · он почти настиг');
      say(r, 'Завал! Поправляйся скорее');
      effect('drop');
    } else if (pursuit.barricadeRead === 'near') {
      pursuit.lureArmed = true;
      pushEvent(r, 'decision', 'Рискованный объезд · преследователь идёт на завал');
    }
  }
  if (pursuit.lureArmed && !pursuit.barricadeSprung && previousPursuerZ < PURSUIT_BARRICADE.z && pursuit.pursuerZ >= PURSUIT_BARRICADE.z) {
    pursuit.barricadeSprung = true;
    if (Math.abs(pursuit.pursuerX - PURSUIT_BARRICADE.x) < PURSUIT_BARRICADE.halfWidth + 1.15) {
      pursuit.distance = clamp(pursuit.distance + 12, 0, 90);
      pursuit.pursuerZ = r.z - pursuit.distance;
      pushEvent(r, 'trap', 'Преследователь зарылся в завал');
      say(r, 'Он зарылся в завал!');
      effect('trap');
    }
  }

  if (pursuit.distance < 5.5 && pursuit.catchCooldown <= 0) {
    pursuit.catchCooldown = 4;
    pursuit.catches++;
    pursuit.distance = 21;
    pursuit.pursuerZ = r.z - pursuit.distance;
    r.skid = Math.max(r.skid, 0.85);
    r.speed = Math.max(24, r.speed - 7);
    pushEvent(r, 'catch', 'Ледяной удар · мягкое восстановление');
    say(r, 'Он толкнул сани! Держись и уходи', 2);
    effect('catch');
  } else if (pursuit.distance < 13 && pursuit.dangerCooldown <= 0) {
    pursuit.dangerCooldown = 2.4;
    pushEvent(r, 'warning', 'Преследователь совсем близко');
    effect('danger');
  }

  pursuit.threat = clamp(1 - pursuit.distance / 42, 0, 1);
  if (before < stand.end && r.z >= stand.end) {
    pursuit.finished = true;
    pursuit.result = pursuit.catches === 0 && pursuit.distance > 14
      ? 'Преследователь перехитрен'
      : pursuit.catches <= 1
        ? 'Удалось уйти после ошибки'
        : 'Преследователь диктовал темп';
    pushEvent(r, 'finish', pursuit.result);
    say(r, pursuit.result, 2);
    effect('finish');
  }
}

function updateAvalanche(r: Race, before: number, effect: (id: Effect) => void) {
  const avalanche = r.playground?.avalanche;
  if (!avalanche) return;
  const stand = PLAYGROUND_STANDS.avalanche;
  if (!avalanche.started && before < stand.start && r.z >= stand.start) {
    avalanche.started = true;
    avalanche.lastGatesHit = r.gatesHit;
    avalanche.lastPerfects = r.perfects;
    avalanche.lastLandings = r.landings;
    avalanche.lastSkid = r.skid;
    pushEvent(r, 'warning', 'Сверху сошла лавина');
    say(r, 'Снег за спиной проснулся!', 2.1);
    effect('avalanche');
  }
  if (!avalanche.started || avalanche.finished) return;

  avalanche.warningCooldown = Math.max(0, avalanche.warningCooldown - STEP);
  const progress = ease(stand.start, stand.end, r.z);
  const flowPressure = 1.05 + progress * 1.15;
  const speedHelp = clamp((r.speed - 39) * 0.1, -0.7, 0.8);
  avalanche.distance = clamp(
    avalanche.distance + (speedHelp - flowPressure) * STEP,
    0,
    80,
  );

  const gateDelta = r.gatesHit - avalanche.lastGatesHit;
  if (gateDelta > 0) {
    avalanche.distance = clamp(avalanche.distance + 2.6 * gateDelta, 0, 80);
    avalanche.lastGatesHit = r.gatesHit;
    pushEvent(r, 'success', 'Чистая линия · лавина отстала');
  }
  const perfectDelta = r.perfects - avalanche.lastPerfects;
  if (perfectDelta > 0) {
    avalanche.distance = clamp(avalanche.distance + 4.2 * perfectDelta, 0, 80);
    avalanche.lastPerfects = r.perfects;
    pushEvent(r, 'success', 'Дуга разогнала сани от лавины');
  }
  const landingDelta = r.landings - avalanche.lastLandings;
  if (landingDelta > 0) {
    avalanche.distance = clamp(avalanche.distance + 3 * landingDelta, 0, 80);
    avalanche.lastLandings = r.landings;
  }
  if (r.skid > 0.5 && avalanche.lastSkid <= 0.5) {
    avalanche.distance = Math.max(0, avalanche.distance - 4.5);
    pushEvent(r, 'warning', 'Скольжение · лавина ускорилась');
  }
  avalanche.lastSkid = r.skid;

  if (avalanche.distance < 2) {
    avalanche.warningCooldown = 4;
    avalanche.whiteouts++;
    avalanche.distance = 20;
    r.skid = Math.max(r.skid, 0.9);
    r.speed = Math.max(24, r.speed - 7);
    pushEvent(r, 'catch', 'Снежная волна накрыла · мягкое восстановление');
    say(r, 'Волна накрыла! Выбирайся и держи линию', 2.1);
    effect('avalanche');
  } else if (avalanche.distance < 10 && avalanche.warningCooldown <= 0) {
    avalanche.warningCooldown = 1.8;
    pushEvent(r, 'warning', 'Лавина уже за полозьями');
    effect('danger');
  }

  avalanche.threat = clamp(1 - avalanche.distance / 38, 0, 1);
  if (before < stand.end && r.z >= stand.end) {
    avalanche.finished = true;
    avalanche.result = avalanche.whiteouts === 0 && avalanche.distance > 12
      ? 'Лавина осталась за спиной'
      : avalanche.whiteouts === 0
        ? 'Лавина дышала в спину'
        : avalanche.whiteouts <= 1
          ? 'Удалось восстановиться после волны'
          : 'Лавина съела темп';
    pushEvent(r, 'finish', avalanche.result);
    say(r, avalanche.result, 2);
    effect('finish');
  }
}

function updateFinale(r: Race, before: number, effect: (id: Effect) => void) {
  const finale = r.playground?.finale;
  if (!finale) return;

  for (const lantern of finale.lanterns) {
    if (lantern.hit || lantern.missed || !(before < lantern.z && r.z >= lantern.z)) continue;
    if (Math.abs(r.x - lantern.x) < 1.85) {
      lantern.hit = true;
      finale.hits++;
      const text = `Световой резонатор · ${finale.hits}/3`;
      pushEvent(r, 'finale', text);
      say(r, text);
      effect('finale');
    } else {
      lantern.missed = true;
      pushEvent(r, 'missed_pickup', 'Резонатор пропущен');
    }
  }

  finale.unlocked = finale.hits >= 2;
  if (finale.unlocked && !finale.unlockAnnounced && r.z > FINALE_LIP - 55) {
    finale.unlockAnnounced = true;
    pushEvent(r, 'finale', 'Световая дорога открывается');
    say(r, 'Световая дорога открывается!');
    effect('finale');
  }

  if (finale.unlocked && !finale.glideUsed && before < FINALE_LIP && r.z >= FINALE_LIP && r.lip === FINALE_LIP && r.air > 0) {
    finale.gliding = true;
    finale.glideUsed = true;
    r.jumpLength = FINALE_GLIDE_END - FINALE_LIP;
    pushEvent(r, 'finale', 'Верхний ярус · держись света');
    say(r, 'Верхний ярус! Держись световой дороги', 2.2);
    effect('finale');
  }

  if (finale.gliding) {
    if (!r.air) {
      finale.gliding = false;
      finale.glideEnded = r.z < FINALE_GLIDE_END - 8;
    } else {
      const deviation = Math.abs(r.x - lightRoadX(r.z));
      if (deviation > 4.35 && r.z < FINALE_GLIDE_END - 28) {
        finale.gliding = false;
        finale.glideEnded = true;
        r.jumpLength = Math.min(r.jumpLength, r.z - r.lip + 18);
        pushEvent(r, 'drop', 'Санки сошли со световой дороги');
        say(r, 'Свет потерян · мягкий спуск вниз');
        effect('drop');
      }
    }
  }

  if (!finale.finished && before < 3845 && r.z >= 3845) {
    finale.finished = true;
    finale.result = finale.glideUsed && !finale.glideEnded
      ? 'Световая дорога пройдена полностью'
      : finale.glideUsed
        ? 'Верхний ярус пройден частично'
        : finale.unlocked
          ? 'Дорога открылась, но вход был пропущен'
          : 'Световая дорога не заряжена';
    pushEvent(r, 'finish', finale.result);
    say(r, finale.result, 2.1);
    effect('finish');
  }
}

export function updatePlayground(r: Race, before: number, effect: (id: Effect) => void) {
  const playground = r.playground;
  if (!playground || r.phase !== 'run') return;
  updateTrain(r, before, effect);
  updatePursuit(r, before, effect);
  updateAvalanche(r, before, effect);
  updateFinale(r, before, effect);
  playground.activeStand = activeStandFor(r);
  playground.threat = Math.max(playground.pursuit?.threat ?? 0, playground.avalanche?.threat ?? 0);
}

export function playgroundSpeedBonus(r: Race) {
  const playground = r.playground;
  if (!playground || r.phase !== 'run') return 0;
  let bonus = 0;
  const train = playground.train;
  if (train && !train.completed && train.chain.length) {
    bonus += Math.min(2.9, train.chain.length * 0.58);
  }
  const pursuit = playground.pursuit;
  if (pursuit?.started && !pursuit.finished) {
    if (pursuit.patches.some((patch) => inPatch(r.z, r.x, patch))) bonus -= 2.7;
  }
  if (playground.finale?.gliding) bonus += 4.2;
  return bonus;
}

export function isFinaleGliding(r: Race) {
  return !!r.playground?.finale?.gliding;
}

export function playgroundHint(r: Race) {
  const playground = r.playground;
  if (!playground || r.phase !== 'run') return '';
  if (r.winterRun && r.releaseWindow) return 'Отпусти для разгона';
  if (r.time < r.noticeUntil && r.notice) return r.notice;

  const active = playground.activeStand;
  if (active === 'train' && playground.train) {
    const train = playground.train;
    if (train.tailRisk > 0.58) return 'Хвост у края — вернись к центру';
    const next = train.passengers.find((passenger) => !passenger.taken && !passenger.missed && passenger.z > r.z - 3);
    if (next && next.z - r.z < 92) {
      if (next.risky) return 'Попутчик у моста: взять или объехать?';
      const side = next.x > r.x + 0.5 ? 'слева' : next.x < r.x - 0.5 ? 'справа' : 'по линии';
      return `Попутчик ${side} · хвост ускоряет сани`;
    }
    if (r.z > 1660 && r.z < 1845) return 'Мост короче, но хвост может соскользнуть';
    if (r.high && r.z > 1910 && r.z < 2250) return 'Держи хвост между огнями моста';
    if (train.chain.length) return `Цепочка ${train.chain.length} · широкий ход безопаснее`;
    return 'Собирай попутчиков у края трассы';
  }

  if (active === 'pursuit' && playground.pursuit) {
    const pursuit = playground.pursuit;
    if (pursuit.distance < 10) return 'Он близко — лёд или завал дадут отрыв';
    const patch = pursuit.patches.find((item) => !item.pursuerSprung && item.end > r.z);
    if (patch && patch.start - r.z < 115 && patch.start > r.z) return 'Тонкий лёд замедлит тяжёлого преследователя';
    if (!pursuit.barricadeRead && PURSUIT_BARRICADE.z - r.z < 125 && PURSUIT_BARRICADE.z > r.z) return 'Пройди близко к завалу, но не в него';
    if (pursuit.threat > 0.55) return 'Слышишь лёд? Не делай ошибок';
    return 'Чистые ворота и дуги увеличивают отрыв';
  }

  if (active === 'avalanche' && playground.avalanche) {
    const avalanche = playground.avalanche;
    if (!avalanche.started && r.z > PLAYGROUND_STANDS.avalanche.start - 85) return 'Тихо… снег над склоном вот-вот сойдёт';
    if (avalanche.distance < 9) return 'Лавина рядом — без ошибок!';
    if (r.z < 3060) return 'Прыжок, затем боковой объезд — держи темп';
    if (r.z > 3150 && r.z < 3390) return 'Идеальная дуга отодвинет лавину';
    return 'Хорошая серия замедляет лавину';
  }

  if (active === 'finale' && playground.finale) {
    const finale = playground.finale;
    if (finale.gliding) return 'Оставайся в свете — дорога держит скорость';
    const next = finale.lanterns.find((lantern) => !lantern.hit && !lantern.missed && lantern.z > r.z - 3);
    if (next && next.z - r.z < 90) return 'Зажги резонатор у световой дороги';
    if (finale.unlocked && r.z < FINALE_LIP) return 'Дорога заряжена — прыгай со светового трамплина';
    if (!finale.unlocked && r.z < FINALE_LIP) return 'Нужны 2 резонатора из 3';
    return '';
  }
  return '';
}

export function playgroundHudLines(r: Race) {
  const playground = r.playground;
  if (!playground) return [];
  const lines: string[] = [];
  if (playground.activeStand) lines.push(PLAYGROUND_STANDS[playground.activeStand].label);
  const train = playground.train;
  if (playground.activeStand === 'train' && train) {
    lines.push(`Цепочка ${train.chain.length} · максимум ${train.maxChain}`);
    if (train.tailRisk > 0.08) lines.push(`Хвост · риск ${Math.round(train.tailRisk * 100)}%`);
  }
  const pursuit = playground.pursuit;
  if (pursuit?.started && !pursuit.finished && (playground.activeStand === 'pursuit' || pursuit.threat > 0.4)) {
    lines.push(`Преследователь · ${Math.max(0, Math.round(pursuit.distance))} м`);
  }
  const avalanche = playground.avalanche;
  if (avalanche?.started && !avalanche.finished && (playground.activeStand === 'avalanche' || avalanche.threat > 0.4)) {
    lines.push(`Лавина · ${Math.max(0, Math.round(avalanche.distance))} м`);
  }
  const finale = playground.finale;
  if (playground.activeStand === 'finale' && finale) {
    lines.push(finale.gliding ? 'Световая дорога активна' : `Резонаторы ${finale.hits}/3`);
  }
  const latest = playground.events[0];
  if (latest && r.z - latest.z < 170) lines.push(latest.text);
  return lines.slice(0, 4);
}
