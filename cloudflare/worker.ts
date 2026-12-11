// Cloudflare Workers + Durable Objects backend for «Ледяной Желоб»
// Implements 1:1 WebSocket room/matchmaking/telemetry parity with server.ts

interface Env {
  ROOMS: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
  PROFILES: DurableObjectNamespace;
  TELEGRAM_BOT_TOKEN?: string;
  ALLOW_UNVERIFIED_CLIENTS?: string;
}

type TrackModeId = 'glacier' | 'aurora' | 'peak' | 'canyon' | 'village' | 'expedition';
type SledSkinId = 'classic_wood' | 'arctic_carbon' | 'olympic_gold' | 'cyber_skiff';

interface PlayerInput {
  id: string;
  name: string;
  handle: string;
  skinId: SledSkinId;
}

interface RoomPlayer {
  clientId: string;
  ws: WebSocket;
  id: string;
  name: string;
  handle: string;
  skinId: SledSkinId;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  finishTime: number | null;
  maxSpeedKmh: number;
  tricksDone: number;
  z: number;
  x: number;
  y: number;
  vx: number;
  roll: number;
  flipProgress: number;
  nitroActive: boolean;
  speedKmh: number;
  telemetrySamples?: number;
  lastTelemetryAt?: number;
  lastTelemetryZ?: number;
  invalidTelemetry?: boolean;
  lastFrostWaveAt?: number;
  emote: string | null;
  emoteAt: number;
}

interface ReferralOpenRecord {
  openedAt: number;
  name: string | null;
  handle: string | null;
}

type StoredReferralOpen = number | Partial<ReferralOpenRecord> | null | undefined;

function normalizeReferralOpenRecord(value: StoredReferralOpen): ReferralOpenRecord | null {
  const openedAt =
    typeof value === 'number'
      ? value
      : value && typeof value.openedAt === 'number'
        ? value.openedAt
        : null;
  if (openedAt === null || !Number.isFinite(openedAt)) return null;
  return {
    openedAt,
    name: value && typeof value === 'object' && typeof value.name === 'string' ? value.name.slice(0, 64) : null,
    handle: value && typeof value === 'object' && typeof value.handle === 'string' ? value.handle.slice(0, 64) : null,
  };
}

interface Room {
  code: string;
  trackId: TrackModeId;
  status: 'lobby' | 'racing' | 'results';
  raceSeed: string | null;
  raceStartedAt: number | null;
  hostId: string;
  players: Map<string, RoomPlayer>;
  createdAt: number;
}

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RACE_COUNTDOWN_SECONDS = 2.6;
const FINISH_NETWORK_GRACE_SECONDS = 0.75;
const MIN_FINISH_SECONDS = 20;
const MAX_TELEMETRY_SPEED_MPS = 100;
const FROST_WAVE_MIN_INTERVAL_MS = 8000;
const FROST_WAVE_MIN_ACTIVE_SECONDS = 5;
const MIN_FINISH_TELEMETRY_SAMPLES = 10;
const TRACK_LENGTHS: Record<TrackModeId, number> = {
  glacier: 3900,
  aurora: 4050,
  peak: 4200,
  canyon: 4100,
  village: 3950,
  expedition: 4300,
};
const FINISH_TELEMETRY_RATIO = 0.95;

function ingestRaceTelemetry(
  player: RoomPlayer,
  msg: Record<string, unknown>,
  trackId: TrackModeId,
  raceStartedAt: number | null
): boolean {
  const z = Number(msg.z);
  const trackLength = TRACK_LENGTHS[trackId];
  const now = Date.now();
  const lastZ = player.lastTelemetryZ ?? player.z;

  if (!Number.isFinite(z) || z < -2 || z > trackLength * 1.08 || z < lastZ - 5) {
    player.invalidTelemetry = true;
    return false;
  }
  if (raceStartedAt) {
    const activeSeconds = Math.max(0, (now - raceStartedAt) / 1000 - RACE_COUNTDOWN_SECONDS);
    if (z > activeSeconds * MAX_TELEMETRY_SPEED_MPS + 10) {
      player.invalidTelemetry = true;
      return false;
    }
  }

  player.telemetrySamples = (player.telemetrySamples || 0) + 1;
  player.lastTelemetryAt = now;
  player.lastTelemetryZ = z;
  player.z = z;
  player.x = Number(msg.x) || 0;
  player.y = Number(msg.y) || 0;
  player.vx = Number(msg.vx) || 0;
  player.roll = Number(msg.roll) || 0;
  player.flipProgress = Number(msg.flipProgress) || 0;
  player.nitroActive = Boolean(msg.nitroActive);
  player.speedKmh = Number(msg.speedKmh) || 0;
  return true;
}

function hasFinishTelemetryEvidence(player: RoomPlayer, trackId: TrackModeId): boolean {
  return (
    !player.invalidTelemetry &&
    (player.telemetrySamples || 0) >= MIN_FINISH_TELEMETRY_SAMPLES &&
    player.z >= TRACK_LENGTHS[trackId] * FINISH_TELEMETRY_RATIO
  );
}

function validatedFinishTime(reported: unknown, raceStartedAt: number | null): number {
  const raw = Number(reported);
  const clientTime = Number.isFinite(raw) ? raw : 0;
  if (!raceStartedAt) {
    return Math.max(MIN_FINISH_SECONDS, clientTime);
  }
  const serverObserved = (Date.now() - raceStartedAt) / 1000 - RACE_COUNTDOWN_SECONDS - FINISH_NETWORK_GRACE_SECONDS;
  const floor = Math.max(MIN_FINISH_SECONDS, serverObserved);
  return Number(Math.max(clientTime, floor).toFixed(2));
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Telegram-Init-Data',
};

function makeCode(len = 5): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return out;
}

function sanitizeTrack(raw: unknown): TrackModeId {
  if (raw === 'aurora' || raw === 'peak' || raw === 'canyon' || raw === 'village' || raw === 'expedition') return raw;
  return 'glacier';
}

function sanitizeSkin(raw: unknown): SledSkinId {
  if (raw === 'arctic_carbon' || raw === 'olympic_gold' || raw === 'cyber_skiff') return raw;
  return 'classic_wood';
}

function telegramInitDataFromMessage(msg: Record<string, unknown>): string {
  const auth = msg.auth && typeof msg.auth === 'object' ? (msg.auth as Record<string, unknown>) : null;
  return typeof auth?.initData === 'string' ? auth.initData : '';
}

function hexFromBuffer(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface VerifiedTelegramPayload {
  playerId: string;
  startParam: string | null;
}

async function parseVerifiedTelegramInitData(initData: string, botToken: string): Promise<VerifiedTelegramPayload | null> {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');

    const authDate = Number(params.get('auth_date') || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!authDate || authDate > nowSec + 300 || nowSec - authDate > 86400) return null;

    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');
    const encoder = new TextEncoder();
    const webAppDataKey = await crypto.subtle.importKey(
      'raw',
      encoder.encode('WebAppData'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const secret = await crypto.subtle.sign('HMAC', webAppDataKey, encoder.encode(botToken));
    const secretKey = await crypto.subtle.importKey(
      'raw',
      secret,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const actual = hexFromBuffer(await crypto.subtle.sign('HMAC', secretKey, encoder.encode(dataCheckString)));
    if (actual.length !== hash.length) return null;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ hash.charCodeAt(i);
    if (diff !== 0) return null;

    const userRaw = params.get('user');
    if (!userRaw) return null;
    const user = JSON.parse(userRaw) as { id?: number | string };
    if (!user.id) return null;
    return {
      playerId: `tg_${user.id}`,
      startParam: params.get('start_param'),
    };
  } catch {
    return null;
  }
}

async function verifyTelegramInitData(initData: string, botToken: string): Promise<string | null> {
  return (await parseVerifiedTelegramInitData(initData, botToken))?.playerId || null;
}

async function isVerifiedPlayerMessage(
  msg: Record<string, unknown>,
  player: PlayerInput,
  env: Env
): Promise<boolean> {
  if (env.ALLOW_UNVERIFIED_CLIENTS === 'true') return true;
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return false;
  const verifiedId = await verifyTelegramInitData(telegramInitDataFromMessage(msg), botToken);
  return verifiedId === player.id;
}

async function apiPlayerIdFromRequest(
  request: Request,
  body: Record<string, unknown>,
  env: Env
): Promise<string | null> {
  const playerId = typeof body.playerId === 'string' ? body.playerId.trim().slice(0, 40) : '';
  if (!playerId) return null;
  if (env.ALLOW_UNVERIFIED_CLIENTS === 'true') return playerId;

  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;
  const initData = request.headers.get('x-telegram-init-data') || '';
  const verifiedId = await verifyTelegramInitData(initData, botToken);
  return verifiedId === playerId ? verifiedId : null;
}

function sanitizeProfilePayload(raw: unknown, playerId: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const profile = raw as Record<string, unknown>;
  if (profile.id !== playerId) return null;
  if (JSON.stringify(profile).length > 64 * 1024) return null;
  return profile;
}

const CHALLENGE_MAX_BYTES = 16 * 1024;
const CHALLENGE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const CHALLENGE_RATE_WINDOW_MS = 60_000;
const CHALLENGE_RATE_LIMIT = 12;
const CHALLENGE_SEED_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function compactLegacyChallengeGhost(raw: unknown, maxSamples = 120): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const ghost = raw as Record<string, unknown>;
  if (!Array.isArray(ghost.samples) || ghost.samples.length <= maxSamples) return raw;
  const samples = ghost.samples;
  const lastSample = samples[samples.length - 1];
  const stride = Math.ceil((samples.length - 1) / (maxSamples - 1));
  const compacted = samples.filter((_, index) => index % stride === 0);
  if (lastSample && compacted[compacted.length - 1] !== lastSample) {
    if (compacted.length >= maxSamples) {
      compacted[compacted.length - 1] = lastSample;
    } else {
      compacted.push(lastSample);
    }
  }
  return { ...ghost, samples: compacted, isCompacted: true };
}

function isStoredChallengeRecord(raw: unknown): raw is { ghost: unknown; expiresAt: number } {
  return Boolean(
    raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw) &&
      'ghost' in raw &&
      typeof (raw as { expiresAt?: unknown }).expiresAt === 'number'
  );
}

function sanitizeChallengeGhost(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (JSON.stringify(raw).length > CHALLENGE_MAX_BYTES) return null;
  const ghost = raw as Record<string, unknown>;
  const seed = typeof ghost.seed === 'string' ? ghost.seed : '';
  const finishTime = Number(ghost.finishTime);
  const samplesRaw = Array.isArray(ghost.samples) ? ghost.samples : null;
  if (!CHALLENGE_SEED_PATTERN.test(seed) || !Number.isFinite(finishTime) || finishTime < 15 || finishTime > 180) {
    return null;
  }
  if (!samplesRaw || samplesRaw.length < 8 || samplesRaw.length > 180) return null;

  const samples: Array<{ t: number; z: number; x: number; roll: number }> = [];
  for (const sampleRaw of samplesRaw) {
    if (!sampleRaw || typeof sampleRaw !== 'object' || Array.isArray(sampleRaw)) return null;
    const sample = sampleRaw as Record<string, unknown>;
    const t = Number(sample.t);
    const z = Number(sample.z);
    const x = Number(sample.x);
    const roll = Number(sample.roll);
    if (
      !Number.isFinite(t) ||
      !Number.isFinite(z) ||
      !Number.isFinite(x) ||
      !Number.isFinite(roll) ||
      t < 0 ||
      t > 180 ||
      z < -5 ||
      z > 4600 ||
      Math.abs(x) > 25 ||
      Math.abs(roll) > 12
    ) {
      return null;
    }
    samples.push({
      t: Number(t.toFixed(2)),
      z: Number(z.toFixed(2)),
      x: Number(x.toFixed(3)),
      roll: Number(roll.toFixed(3)),
    });
  }

  return {
    id: typeof ghost.id === 'string' ? ghost.id.slice(0, 48) : `challenge_${Date.now()}`,
    racerName: typeof ghost.racerName === 'string' && ghost.racerName.trim() ? ghost.racerName.trim().slice(0, 22) : 'Соперник',
    handle: typeof ghost.handle === 'string' && ghost.handle.trim() ? ghost.handle.trim().slice(0, 24) : '@rider',
    creatorId: typeof ghost.creatorId === 'string' && ghost.creatorId.trim() ? ghost.creatorId.trim().slice(0, 40) : undefined,
    skinId: sanitizeSkin(ghost.skinId),
    finishTime: Number(finishTime.toFixed(2)),
    seed,
    trackId: sanitizeTrack(ghost.trackId),
    samples,
  };
}

function sanitizePlayer(raw: unknown, fallbackId: string): PlayerInput {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 40) : fallbackId;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 22) : 'Райдер';
  const handle = typeof obj.handle === 'string' && obj.handle.trim() ? obj.handle.trim().slice(0, 24) : '@rider';
  return {
    id,
    name,
    handle,
    skinId: sanitizeSkin(obj.skinId),
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  try {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  } catch {
    // Ignore closed socket writes
  }
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    trackId: room.trackId,
    status: room.status,
    raceSeed: room.raceSeed,
    raceStartedAt: room.raceStartedAt,
    serverNow: Date.now(),
    hostId: room.hostId,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      handle: p.handle,
      skinId: p.skinId,
      ready: p.ready,
      isHost: p.id === room.hostId,
      connected: p.connected,
      finishTime: p.finishTime,
      maxSpeedKmh: p.maxSpeedKmh,
      tricksDone: p.tricksDone,
      z: p.z,
      x: p.x,
      y: p.y,
      vx: p.vx,
      roll: p.roll,
      flipProgress: p.flipProgress,
      nitroActive: p.nitroActive,
      speedKmh: p.speedKmh,
    })),
  };
}

function createRoomPlayer(
  clientId: string,
  ws: WebSocket,
  player: PlayerInput,
  isHost: boolean
): RoomPlayer {
  return {
    clientId,
    ws,
    ...player,
    ready: false,
    isHost,
    connected: true,
    finishTime: null,
    maxSpeedKmh: 0,
    tricksDone: 0,
    z: 0,
    x: 0,
    y: 0,
    vx: 0,
    roll: 0,
    flipProgress: 0,
    nitroActive: false,
    speedKmh: 0,
    emote: null,
    emoteAt: 0,
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, runtime: 'cloudflare-workers' }, { headers: CORS_HEADERS });
    }

    if (url.pathname === '/api/profile/get' || url.pathname === '/api/profile/save') {
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS_HEADERS });
      }
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400, headers: CORS_HEADERS });
      }
      const playerId = await apiPlayerIdFromRequest(request, body, env);
      if (!playerId) {
        return Response.json({ error: 'Telegram profile auth failed' }, { status: 401, headers: CORS_HEADERS });
      }
      const id = env.PROFILES.idFromName(playerId);
      const stub = env.PROFILES.get(id);
      const forwarded = new Request(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const res = await stub.fetch(forwarded);
      const headers = new Headers(res.headers);
      Object.entries(CORS_HEADERS).forEach(([k, v]) => headers.set(k, v));
      return new Response(res.body, { status: res.status, headers });
    }

    if (
      url.pathname === '/api/challenge' ||
      url.pathname.startsWith('/api/challenge/') ||
      url.pathname.startsWith('/api/referral/')
    ) {
      const id = env.MATCHMAKER.idFromName('global-hub');
      const stub = env.MATCHMAKER.get(id);
      const res = await stub.fetch(request);
      const headers = new Headers(res.headers);
      Object.entries(CORS_HEADERS).forEach(([k, v]) => headers.set(k, v));
      return new Response(res.body, { status: res.status, headers });
    }

    if (url.pathname === '/ws') {
      const roomCode = url.searchParams.get('room')?.toUpperCase();
      if (roomCode) {
        const doId = env.ROOMS.idFromName(`room_${roomCode}`);
        return env.ROOMS.get(doId).fetch(request);
      }
      const hubId = env.MATCHMAKER.idFromName('global-hub');
      return env.MATCHMAKER.get(hubId).fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};

interface StoredProfileRecord {
  profile: Record<string, unknown>;
  updatedAt: number;
}

export class ProfileDO {
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const playerId = typeof body.playerId === 'string' ? body.playerId.trim().slice(0, 40) : '';
    if (!playerId) {
      return Response.json({ error: 'Missing playerId' }, { status: 400 });
    }

    if (url.pathname === '/api/profile/get') {
      const record = await this.state.storage.get<StoredProfileRecord>('record');
      if (!record) return Response.json({ profile: null, updatedAt: 0 });
      return Response.json(record);
    }

    if (url.pathname === '/api/profile/save') {
      const profile = sanitizeProfilePayload(body.profile, playerId);
      if (!profile) {
        return Response.json({ error: 'Invalid profile payload' }, { status: 400 });
      }
      const record: StoredProfileRecord = { profile, updatedAt: Date.now() };
      await this.state.storage.put('record', record);
      return Response.json(record);
    }

    return Response.json({ error: 'Not found' }, { status: 404 });
  }
}

export class MatchmakerDO {
  private state: DurableObjectState;
  private rooms = new Map<string, Room>();
  private clientToRoom = new Map<string, string>();
  private queue: Array<{ clientId: string; ws: WebSocket; player: PlayerInput; trackId: TrackModeId }> = [];
  private env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  private broadcastRoom(room: Room, payload: unknown, excludeClientId?: string) {
    const encoded = JSON.stringify(payload);
    room.players.forEach((p) => {
      if (excludeClientId && p.clientId === excludeClientId) return;
      if (p.ws.readyState === 1) {
        try {
          p.ws.send(encoded);
        } catch {
          // Ignore closed socket
        }
      }
    });
  }

  private broadcastRoomState(room: Room) {
    this.broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
  }

  private removeFromQueue(clientId: string) {
    const idx = this.queue.findIndex((q) => q.clientId === clientId);
    if (idx !== -1) this.queue.splice(idx, 1);
  }

  private leaveCurrentRoom(clientId: string) {
    const code = this.clientToRoom.get(clientId);
    if (!code) return;
    this.clientToRoom.delete(clientId);

    const room = this.rooms.get(code);
    if (!room) return;

    room.players.delete(clientId);
    if (room.players.size === 0) {
      this.rooms.delete(code);
      return;
    }

    const remaining = Array.from(room.players.values());
    if (!remaining.some((p) => p.id === room.hostId)) {
      room.hostId = remaining[0].id;
      remaining[0].isHost = true;
    }

    // If one racer leaves a live duel, let the remaining rider finish and receive
    // server-confirmed results instead of silently invalidating their run.

    this.broadcastRoomState(room);
  }

  private handleSocketDisconnect(clientId: string) {
    const code = this.clientToRoom.get(clientId);
    if (!code) return;
    const room = this.rooms.get(code);
    const player = room?.players.get(clientId);
    if (!room || !player || room.status !== 'racing') {
      this.leaveCurrentRoom(clientId);
      return;
    }

    this.clientToRoom.delete(clientId);
    player.connected = false;
    this.broadcastRoomState(room);
    if (Array.from(room.players.values()).some((p) => p.connected && p.finishTime !== null)) {
      this.computeAndBroadcastResults(room);
    }
  }

  private tryStartRoomRace(room: Room) {
    const list = Array.from(room.players.values());
    if (list.length < 2) return;
    if (!list.every((p) => p.ready)) return;

    const startedAt = Date.now();
    room.status = 'racing';
    room.raceSeed = `live_${room.code}_${startedAt}`;
    room.raceStartedAt = startedAt;
    list.forEach((p) => {
      p.finishTime = null;
      p.maxSpeedKmh = 0;
      p.tricksDone = 0;
      p.z = 0;
      p.x = 0;
      p.y = 0;
      p.vx = 0;
      p.roll = 0;
      p.flipProgress = 0;
      p.nitroActive = false;
      p.speedKmh = 0;
      p.telemetrySamples = 0;
      p.lastTelemetryAt = startedAt + RACE_COUNTDOWN_SECONDS * 1000;
      p.lastTelemetryZ = 0;
      p.invalidTelemetry = false;
      p.lastFrostWaveAt = undefined;
      p.emote = null;
    });

    this.broadcastRoomState(room);
    this.broadcastRoom(room, {
      type: 'race:start',
      code: room.code,
      trackId: room.trackId,
      raceSeed: room.raceSeed,
      raceStartedAt: room.raceStartedAt,
      players: serializeRoom(room).players,
    });
  }

  private broadcastRivalsTelemetry(room: Room, senderClientId: string) {
    const now = Date.now();
    room.players.forEach((recipient) => {
      if (recipient.clientId === senderClientId) return;
      const rivals: Array<Record<string, unknown>> = [];
      room.players.forEach((other) => {
        if (other.clientId === recipient.clientId) return;
        const emoteActive = other.emote && now - other.emoteAt < 2800 ? other.emote : null;
        rivals.push({
          id: other.id,
          name: other.name,
          handle: other.handle,
          skinId: other.skinId,
          z: other.z,
          x: other.x,
          y: other.y,
          vx: other.vx,
          roll: other.roll,
          flipProgress: other.flipProgress,
          nitroActive: other.nitroActive,
          speedKmh: other.speedKmh,
          finished: other.finishTime !== null,
          finishTime: other.finishTime,
          emote: emoteActive,
          emoteAt: other.emoteAt,
        });
      });
      sendJson(recipient.ws, { type: 'race:rivals', rivals });
    });
  }

  private computeAndBroadcastResults(room: Room) {
    const list = Array.from(room.players.values());
    const connectedPlayers = list.filter((p) => p.connected);
    const allFinished = connectedPlayers.length > 0 && connectedPlayers.every((p) => p.finishTime !== null);
    const sorted = [...list].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.z - a.z;
    });

    const results = sorted.map((p, idx) => ({
      id: p.id,
      name: p.name,
      handle: p.handle,
      skinId: p.skinId,
      finishTime: p.finishTime,
      maxSpeedKmh: p.maxSpeedKmh,
      tricksDone: p.tricksDone,
      rank: idx + 1,
    }));

    this.broadcastRoom(room, { type: 'room:results', code: room.code, results });

    if (allFinished) {
      room.status = 'lobby';
      for (const [clientId, player] of room.players.entries()) {
        if (!player.connected) room.players.delete(clientId);
      }
      const remaining = Array.from(room.players.values());
      if (remaining.length > 0 && !remaining.some((p) => p.id === room.hostId)) {
        room.hostId = remaining[0].id;
        remaining[0].isHost = true;
      }
      remaining.forEach((p) => {
        p.ready = false;
      });
      this.broadcastRoomState(room);
    }
  }

  private async challengeRateStorageKey(rateKey: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rateKey));
    return `rl_${hexFromBuffer(digest).slice(0, 32)}`;
  }

  private async isChallengeWriteLimited(rateKey: string): Promise<boolean> {
    const now = Date.now();
    const key = await this.challengeRateStorageKey(rateKey);
    return this.state.storage.transaction(async (txn) => {
      const stored = await txn.get<{ timestamps?: number[]; expiresAt?: number }>(key);
      const active = stored && typeof stored.expiresAt === 'number' && stored.expiresAt > now ? stored : null;
      const recent = (active?.timestamps || []).filter((at) => now - at < CHALLENGE_RATE_WINDOW_MS);
      const record = { timestamps: recent, expiresAt: now + CHALLENGE_RATE_WINDOW_MS };
      if (recent.length >= CHALLENGE_RATE_LIMIT) {
        await txn.put(key, record);
        return true;
      }
      record.timestamps = [...recent, now];
      await txn.put(key, record);
      return false;
    });
  }

  private async cleanupExpiredChallenges(): Promise<void> {
    const now = Date.now();
    const entries = await this.state.storage.list<unknown>({ prefix: 'ch_' });
    const expiredKeys: string[] = [];
    for (const [key, stored] of entries.entries()) {
      if (isStoredChallengeRecord(stored)) {
        if (stored.expiresAt <= now) expiredKeys.push(key);
        continue;
      }
      const legacyGhost = sanitizeChallengeGhost(compactLegacyChallengeGhost(stored));
      if (legacyGhost) {
        await this.state.storage.put(key, { ghost: legacyGhost, expiresAt: now + CHALLENGE_TTL_MS });
      } else {
        expiredKeys.push(key);
      }
    }
    if (expiredKeys.length > 0) {
      await this.state.storage.delete(expiredKeys);
    }

    const rateEntries = await this.state.storage.list<{ expiresAt?: number }>({ prefix: 'rl_' });
    const expiredRateKeys: string[] = [];
    for (const [key, record] of rateEntries.entries()) {
      if (!record || typeof record.expiresAt !== 'number' || record.expiresAt <= now) {
        expiredRateKeys.push(key);
      }
    }
    if (expiredRateKeys.length > 0) {
      await this.state.storage.delete(expiredRateKeys);
    }
  }

  private async referralProfileSummary(playerId: string): Promise<{ name: string | null; handle: string | null; bestTime: number | null }> {
    try {
      const id = this.env.PROFILES.idFromName(playerId);
      const stub = this.env.PROFILES.get(id);
      const res = await stub.fetch('https://profiles.internal/api/profile/get', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId }),
      });
      if (!res.ok) return { name: null, handle: null, bestTime: null };
      const data = (await res.json()) as { profile?: Record<string, unknown> | null };
      const profile = data.profile;
      if (!profile) return { name: null, handle: null, bestTime: null };
      const verifiedBestTime = Number(profile.verifiedBestTime);
      const legacyBestTime = Number(profile.bestTime);
      return {
        name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim().slice(0, 64) : null,
        handle: typeof profile.handle === 'string' && profile.handle.trim() ? profile.handle.trim().slice(0, 64) : null,
        bestTime: Number.isFinite(verifiedBestTime) && verifiedBestTime > 0
          ? verifiedBestTime
          : Number.isFinite(legacyBestTime) && legacyBestTime > 0
            ? legacyBestTime
            : null,
      };
    } catch {
      return { name: null, handle: null, bestTime: null };
    }
  }

  private async referralEntries(referrerId: string): Promise<Array<{ id: string; bestTime: number | null } & ReferralOpenRecord>> {
    const record = await this.state.storage.get<{ referees?: Record<string, StoredReferralOpen> }>(`ref_${referrerId}`);
    const entries = Object.entries(record?.referees || {})
      .map(([id, stored]) => {
        const normalized = normalizeReferralOpenRecord(stored);
        return normalized ? { id, ...normalized } : null;
      })
      .filter((entry): entry is { id: string } & ReferralOpenRecord => entry !== null)
      .slice(0, 50);
    return Promise.all(entries.map(async (entry) => {
      const summary = await this.referralProfileSummary(entry.id);
      return {
        ...entry,
        name: summary.name || entry.name,
        handle: summary.handle || entry.handle,
        bestTime: summary.bestTime,
      };
    }));
  }

  private async challengeCreatorId(shortId: string): Promise<string | null> {
    const rawId = shortId.replace(/^c_/, '').toLowerCase();
    const stored = await this.state.storage.get<unknown>(`ch_${rawId}`);
    const ghost = isStoredChallengeRecord(stored)
      ? stored.ghost
      : sanitizeChallengeGhost(compactLegacyChallengeGhost(stored));
    if (!ghost || typeof ghost !== 'object' || Array.isArray(ghost)) return null;
    const creatorId = (ghost as Record<string, unknown>).creatorId;
    return typeof creatorId === 'string' && creatorId.trim() ? creatorId.trim().slice(0, 40) : null;
  }

  private async verifiedReferrerIdFromRequest(
    request: Request,
    body: Record<string, unknown>,
    playerId: string
  ): Promise<string | null> {
    if (this.env.ALLOW_UNVERIFIED_CLIENTS === 'true') {
      const devReferrerId = typeof body.referrerId === 'string' ? body.referrerId.trim().slice(0, 40) : '';
      return devReferrerId || null;
    }

    const botToken = this.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!botToken) return null;
    const verified = await parseVerifiedTelegramInitData(request.headers.get('x-telegram-init-data') || '', botToken);
    if (!verified || verified.playerId !== playerId || !verified.startParam) return null;

    if (verified.startParam.startsWith('ref_')) {
      return verified.startParam.slice(4).trim().slice(0, 40) || null;
    }
    if (verified.startParam.startsWith('c_')) {
      return this.challengeCreatorId(verified.startParam.trim().slice(0, 40));
    }
    return null;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if ((url.pathname === '/api/referral/open' || url.pathname === '/api/referral/status') && request.method === 'POST') {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
      }
      const playerId = await apiPlayerIdFromRequest(request, body, this.env);
      if (!playerId) {
        return Response.json({ error: 'Telegram profile auth failed' }, { status: 401 });
      }

      if (url.pathname === '/api/referral/status') {
        const referees = await this.referralEntries(playerId);
        return Response.json({ count: referees.length, referees });
      }

      const referrerId = await this.verifiedReferrerIdFromRequest(request, body, playerId);
      if (!referrerId || referrerId === playerId) {
        return Response.json({ error: 'Invalid referrerId' }, { status: 400 });
      }
      const key = `ref_${referrerId}`;
      const existing = await this.state.storage.get<{ referees?: Record<string, StoredReferralOpen> }>(key);
      const referees = { ...(existing?.referees || {}) };
      const recorded = referees[playerId] === undefined;
      if (recorded) {
        referees[playerId] = {
          openedAt: Date.now(),
          name: typeof body.playerName === 'string' && body.playerName.trim() ? body.playerName.trim().slice(0, 64) : null,
          handle: typeof body.playerHandle === 'string' && body.playerHandle.trim() ? body.playerHandle.trim().slice(0, 64) : null,
        } satisfies ReferralOpenRecord;
        await this.state.storage.put(key, { referees });
      }
      return Response.json({ count: Object.keys(referees).length, recorded });
    }

    if (url.pathname === '/api/challenge' && request.method === 'POST') {
      const contentLength = Number(request.headers.get('content-length') || 0);
      if (contentLength > CHALLENGE_MAX_BYTES + 1024) {
        return Response.json({ error: 'Challenge payload too large' }, { status: 413 });
      }
      const rateKey = request.headers.get('cf-connecting-ip') || 'unknown';
      if (await this.isChallengeWriteLimited(rateKey)) {
        return Response.json({ error: 'Too many challenges' }, { status: 429 });
      }
      let body: { ghost?: unknown; playerId?: unknown };
      try {
        body = (await request.json()) as { ghost?: unknown; playerId?: unknown };
      } catch {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
      }
      const playerId = await apiPlayerIdFromRequest(request, body as Record<string, unknown>, this.env);
      if (!playerId) {
        return Response.json({ error: 'Telegram challenge auth failed' }, { status: 401 });
      }
      const ghost = sanitizeChallengeGhost(body?.ghost);
      if (!ghost || ghost.creatorId !== playerId) {
        return Response.json({ error: 'Invalid challenge payload' }, { status: 400 });
      }
      if (Math.random() < 0.05) {
        await this.cleanupExpiredChallenges();
      }
      const now = Date.now();
      const storedChallengeEntries = await this.state.storage.list({ prefix: 'ch_' });
      if (storedChallengeEntries.size >= 2000) {
        let expiredCount = 0;
        let oldestKey: string | null = null;
        let oldestCreatedAt = Number.POSITIVE_INFINITY;
        for (const [key, value] of storedChallengeEntries.entries()) {
          const record = value as { expiresAt?: unknown; createdAt?: unknown } | null;
          const expiresAt = typeof record?.expiresAt === 'number' ? record.expiresAt : 0;
          const createdAt =
            typeof record?.createdAt === 'number' ? record.createdAt : Math.max(0, expiresAt - CHALLENGE_TTL_MS);
          if (expiresAt <= now) {
            expiredCount += 1;
            await this.state.storage.delete(key);
          } else if (createdAt < oldestCreatedAt) {
            oldestCreatedAt = createdAt;
            oldestKey = key;
          }
        }
        if (storedChallengeEntries.size - expiredCount >= 2000 && oldestKey) {
          await this.state.storage.delete(oldestKey);
        }
      }
      const id = makeCode(6).toLowerCase();
      await this.state.storage.put(`ch_${id}`, {
        ghost,
        createdAt: now,
        expiresAt: now + CHALLENGE_TTL_MS,
      });
      return Response.json({ id: `c_${id}` });
    }

    if (url.pathname.startsWith('/api/challenge/') && request.method === 'GET') {
      const rawId = (url.pathname.split('/').pop() || '').replace(/^c_/, '').toLowerCase();
      const key = `ch_${rawId}`;
      const stored = await this.state.storage.get<unknown>(key);
      if (!stored) {
        return Response.json({ error: 'Challenge not found' }, { status: 404 });
      }
      if (isStoredChallengeRecord(stored)) {
        if (stored.expiresAt <= Date.now()) {
          await this.state.storage.delete(key);
          return Response.json({ error: 'Challenge not found' }, { status: 404 });
        }
        return Response.json({ ghost: stored.ghost });
      }

      const legacyGhost = sanitizeChallengeGhost(compactLegacyChallengeGhost(stored));
      if (!legacyGhost) {
        await this.state.storage.delete(key);
        return Response.json({ error: 'Challenge not found' }, { status: 404 });
      }
      await this.state.storage.put(key, {
        ghost: legacyGhost,
        expiresAt: Date.now() + CHALLENGE_TTL_MS,
      });
      return Response.json({ ghost: legacyGhost });
    }

    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();

      const clientId = `cf_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
      sendJson(server, { type: 'connected', clientId, queueSize: this.queue.length, serverNow: Date.now() });

      server.addEventListener('message', async (evt) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(msg.type || '');

        if (type === 'ping') {
          sendJson(server, { type: 'pong', t: msg.t, serverNow: Date.now() });
          return;
        }

        if (type === 'room:create') {
          this.removeFromQueue(clientId);
          this.leaveCurrentRoom(clientId);

          let code = makeCode(5);
          while (this.rooms.has(code)) code = makeCode(5);

          const player = sanitizePlayer(msg.player, clientId);
          if (!(await isVerifiedPlayerMessage(msg, player, this.env))) {
            sendJson(server, { type: 'error', message: 'Не удалось проверить Telegram initData' });
            return;
          }
          const trackId = sanitizeTrack(msg.trackId);
          const room: Room = {
            code,
            trackId,
            status: 'lobby',
            raceSeed: null,
            hostId: player.id,
            raceStartedAt: null,
            players: new Map(),
            createdAt: Date.now(),
          };
          room.players.set(clientId, createRoomPlayer(clientId, server, player, true));
          this.rooms.set(code, room);
          this.clientToRoom.set(clientId, code);
          this.broadcastRoomState(room);
          return;
        }

        if (type === 'room:join') {
          this.removeFromQueue(clientId);
          this.leaveCurrentRoom(clientId);

          const code = String(msg.code || '').trim().toUpperCase();
          const room = this.rooms.get(code);
          if (!room) {
            sendJson(server, { type: 'error', message: `Комната ${code || '—'} не найдена` });
            return;
          }
          const player = sanitizePlayer(msg.player, clientId);
          if (!(await isVerifiedPlayerMessage(msg, player, this.env))) {
            sendJson(server, { type: 'error', message: 'Не удалось проверить Telegram initData' });
            return;
          }
          if (this.rooms.get(code) !== room) {
            sendJson(server, { type: 'error', message: `Комната ${code || '—'} не найдена` });
            return;
          }

          const sameProfileEntry = Array.from(room.players.entries()).find(([, existing]) => existing.id === player.id);
          if (sameProfileEntry) {
            const [previousClientId, existing] = sameProfileEntry;
            if (existing.ws !== server) {
              try {
                sendJson(existing.ws, {
                  type: 'error',
                  message: 'Этот профиль уже участвует в дуэли с другого устройства',
                });
                existing.ws.close();
              } catch {
                // The previous socket may already be gone.
              }
            }
            room.players.delete(previousClientId);
            existing.clientId = clientId;
            existing.ws = server;
            existing.connected = true;
            existing.name = player.name;
            existing.handle = player.handle;
            existing.skinId = player.skinId;
            room.players.set(clientId, existing);
            this.clientToRoom.set(clientId, code);
            this.broadcastRoomState(room);
            return;
          }
          if (room.players.size >= 4) {
            sendJson(server, { type: 'error', message: 'Комната уже заполнена (максимум 4 игрока)' });
            return;
          }
          if (room.status === 'racing') {
            sendJson(server, { type: 'error', message: 'Заезд в этой комнате уже идёт — дождитесь финиша' });
            return;
          }
          room.players.set(clientId, createRoomPlayer(clientId, server, player, false));
          this.clientToRoom.set(clientId, code);
          this.broadcastRoomState(room);
          return;
        }

        if (type === 'queue:join') {
          this.leaveCurrentRoom(clientId);
          this.removeFromQueue(clientId);

          const player = sanitizePlayer(msg.player, clientId);
          if (!(await isVerifiedPlayerMessage(msg, player, this.env))) {
            sendJson(server, { type: 'error', message: 'Не удалось проверить Telegram initData' });
            return;
          }
          const trackId = sanitizeTrack(msg.trackId);

          const matchIdx = this.queue.findIndex(
            (q) =>
              q.clientId !== clientId &&
              q.ws.readyState === 1 &&
              q.trackId === trackId &&
              q.player.id !== player.id
          );
          if (matchIdx !== -1) {
            const opponent = this.queue.splice(matchIdx, 1)[0];
            let code = makeCode(5);
            while (this.rooms.has(code)) code = makeCode(5);

            const room: Room = {
              code,
              trackId: opponent.trackId,
              status: 'lobby',
              raceSeed: null,
              hostId: opponent.player.id,
              raceStartedAt: null,
              players: new Map(),
              createdAt: Date.now(),
            };
            room.players.set(
              opponent.clientId,
              createRoomPlayer(opponent.clientId, opponent.ws, opponent.player, true)
            );
            room.players.set(clientId, createRoomPlayer(clientId, server, player, false));

            this.rooms.set(code, room);
            this.clientToRoom.set(opponent.clientId, code);
            this.clientToRoom.set(clientId, code);
            this.broadcastRoomState(room);
            return;
          }

          this.queue.push({ clientId, ws: server, player, trackId });
          sendJson(server, {
            type: 'queue:waiting',
            queueSize: this.queue.length,
            trackId,
          });
          return;
        }

        if (type === 'queue:leave') {
          this.removeFromQueue(clientId);
          return;
        }

        if (type === 'room:leave') {
          this.removeFromQueue(clientId);
          this.leaveCurrentRoom(clientId);
          return;
        }

        const code = this.clientToRoom.get(clientId);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room) return;
        const sender = room.players.get(clientId);
        if (!sender) return;

        if (type === 'room:set_track') {
          if (sender.id !== room.hostId || room.status === 'racing') return;
          room.trackId = sanitizeTrack(msg.trackId);
          room.players.forEach((p) => {
            p.ready = false;
          });
          this.broadcastRoomState(room);
          return;
        }

        if (type === 'room:ready') {
          if (room.status === 'racing') return;
          sender.ready = Boolean(msg.ready);
          if (msg.skinId) {
            sender.skinId = sanitizeSkin(msg.skinId);
          }
          this.broadcastRoomState(room);
          this.tryStartRoomRace(room);
          return;
        }

        if (type === 'race:telemetry') {
          if (room.status !== 'racing') return;
          if (!ingestRaceTelemetry(sender, msg, room.trackId, room.raceStartedAt)) return;
          this.broadcastRivalsTelemetry(room, clientId);
          return;
        }

        if (type === 'race:event') {
          if (room.status !== 'racing') return;
          const kind = String(msg.kind || '');
          if (kind === 'frost_wave') {
            const now = Date.now();
            const activeSeconds = room.raceStartedAt ? (now - room.raceStartedAt) / 1000 - RACE_COUNTDOWN_SECONDS : 0;
            const waveCooldownReady = !sender.lastFrostWaveAt || now - sender.lastFrostWaveAt >= FROST_WAVE_MIN_INTERVAL_MS;
            if (activeSeconds >= FROST_WAVE_MIN_ACTIVE_SECONDS && waveCooldownReady) {
              sender.lastFrostWaveAt = now;
              this.broadcastRoom(
                room,
                { type: 'race:incoming_wave', fromId: sender.id, fromName: sender.name },
                clientId
              );
            }
          } else if (kind === 'emote') {
            const emoji = String(msg.value || '🔥').slice(0, 6);
            sender.emote = emoji;
            sender.emoteAt = Date.now();
            this.broadcastRoom(
              room,
              { type: 'race:emote', fromId: sender.id, fromName: sender.name, emoji },
              clientId
            );
          }
          return;
        }

        if (type === 'race:finish') {
          if (room.status !== 'racing') return;
          if (!hasFinishTelemetryEvidence(sender, room.trackId)) {
            sendJson(server, { type: 'error', message: 'Финиш не подтверждён телеметрией трассы' });
            return;
          }
          if (sender.finishTime === null) {
            sender.finishTime = validatedFinishTime(msg.finishTime, room.raceStartedAt);
            sender.maxSpeedKmh = Math.max(0, Number(msg.maxSpeedKmh) || 0);
            sender.tricksDone = Math.max(0, Number(msg.tricksDone) || 0);
          }
          this.computeAndBroadcastResults(room);
        }
      });

      server.addEventListener('close', () => {
        this.removeFromQueue(clientId);
        this.handleSocketDisconnect(clientId);
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('OK');
  }
}

// Optional isolated room DO export (compatible with ?room=CODE routing and wrangler.toml migrations)
export class IceChuteRoomDO {
  private sessions = new Map<string, RoomPlayer>();
  private trackId: TrackModeId = 'glacier';
  private status: 'lobby' | 'racing' | 'results' = 'lobby';
  private raceSeed: string | null = null;
  private raceStartedAt: number | null = null;
  private hostId = '';
  private env: Env;

  constructor(_state: DurableObjectState, env: Env) {
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const url = new URL(request.url);
    const roomCode = (url.searchParams.get('room') || 'ROOM').toUpperCase();

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const clientId = `cf_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
    sendJson(server, { type: 'connected', clientId, queueSize: 0, serverNow: Date.now() });

    server.addEventListener('message', async (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'ping') {
          sendJson(server, { type: 'pong', t: msg.t, serverNow: Date.now() });
          return;
        }

        if (type === 'room:join' || type === 'room:create') {
          const player = sanitizePlayer(msg.player, clientId);
          if (!(await isVerifiedPlayerMessage(msg, player, this.env))) {
            sendJson(server, { type: 'error', message: 'Не удалось проверить Telegram initData' });
            return;
          }

          const sameProfileEntry = Array.from(this.sessions.entries()).find(([, existing]) => existing.id === player.id);
          if (sameProfileEntry) {
            const [previousClientId, existing] = sameProfileEntry;
            if (existing.ws !== server) {
              try {
                sendJson(existing.ws, {
                  type: 'error',
                  message: 'Этот профиль уже участвует в дуэли с другого устройства',
                });
                existing.ws.close();
              } catch {
                // The previous socket may already be gone.
              }
            }
            this.sessions.delete(previousClientId);
            existing.clientId = clientId;
            existing.ws = server;
            existing.connected = true;
            existing.name = player.name;
            existing.handle = player.handle;
            existing.skinId = player.skinId;
            this.sessions.set(clientId, existing);
            this.broadcastRoomState(roomCode);
            return;
          }

          if (this.status === 'racing') {
            sendJson(server, { type: 'error', message: 'Заезд в этой комнате уже идёт — дождитесь финиша' });
            return;
          }
          if (!this.sessions.has(clientId) && this.sessions.size >= 4) {
            sendJson(server, { type: 'error', message: 'Комната уже заполнена (максимум 4 игрока)' });
            return;
          }
          if (!this.hostId) this.hostId = player.id;
          if (type === 'room:create' && msg.trackId) {
            this.trackId = sanitizeTrack(msg.trackId);
          }
          this.sessions.set(clientId, createRoomPlayer(clientId, server, player, player.id === this.hostId));
          this.broadcastRoomState(roomCode);
        } else if (type === 'room:leave') {
          this.sessions.delete(clientId);
          const list = Array.from(this.sessions.values());
          if (list.length > 0 && !list.some((sp) => sp.id === this.hostId)) {
            this.hostId = list[0].id;
            list[0].isHost = true;
          }
          if (list.length > 0) this.broadcastRoomState(roomCode);
        } else if (type === 'room:set_track') {
          const p = this.sessions.get(clientId);
          if (p && p.id === this.hostId && this.status !== 'racing') {
            this.trackId = sanitizeTrack(msg.trackId);
            this.sessions.forEach((sp) => {
              sp.ready = false;
            });
            this.broadcastRoomState(roomCode);
          }
        } else if (type === 'room:ready') {
          const p = this.sessions.get(clientId);
          if (p && this.status !== 'racing') {
            p.ready = Boolean(msg.ready);
            if (msg.skinId) p.skinId = sanitizeSkin(msg.skinId);
            this.broadcastRoomState(roomCode);
            const list = Array.from(this.sessions.values());
            if (list.length >= 2 && list.every((sp) => sp.ready)) {
              const startedAt = Date.now();
              this.status = 'racing';
              this.raceSeed = `live_${roomCode}_${startedAt}`;
              this.raceStartedAt = startedAt;
              list.forEach((sp) => {
                sp.finishTime = null;
                sp.maxSpeedKmh = 0;
                sp.tricksDone = 0;
                sp.telemetrySamples = 0;
                sp.lastTelemetryAt = startedAt + RACE_COUNTDOWN_SECONDS * 1000;
                sp.lastTelemetryZ = 0;
                sp.invalidTelemetry = false;
                sp.lastFrostWaveAt = undefined;
              });
              this.broadcastRoomState(roomCode);
              this.broadcastAll({
                type: 'race:start',
                code: roomCode,
                trackId: this.trackId,
                raceSeed: this.raceSeed,
                raceStartedAt: this.raceStartedAt,
                players: this.serializePlayers(),
              });
            }
          }
        } else if (type === 'race:telemetry') {
          const p = this.sessions.get(clientId);
          if (!p || this.status !== 'racing') return;
          if (!ingestRaceTelemetry(p, msg, this.trackId, this.raceStartedAt)) return;
          this.broadcastRivals(clientId);
        } else if (type === 'race:event') {
          const p = this.sessions.get(clientId);
          if (!p || this.status !== 'racing') return;
          if (msg.kind === 'frost_wave') {
            const now = Date.now();
            const activeSeconds = this.raceStartedAt ? (now - this.raceStartedAt) / 1000 - RACE_COUNTDOWN_SECONDS : 0;
            const waveCooldownReady = !p.lastFrostWaveAt || now - p.lastFrostWaveAt >= FROST_WAVE_MIN_INTERVAL_MS;
            if (activeSeconds >= FROST_WAVE_MIN_ACTIVE_SECONDS && waveCooldownReady) {
              p.lastFrostWaveAt = now;
              this.broadcastExcept(clientId, { type: 'race:incoming_wave', fromId: p.id, fromName: p.name });
            }
          } else if (msg.kind === 'emote') {
            p.emote = String(msg.value || '🔥').slice(0, 6);
            p.emoteAt = Date.now();
            this.broadcastExcept(clientId, {
              type: 'race:emote',
              fromId: p.id,
              fromName: p.name,
              emoji: p.emote,
            });
          }
        } else if (type === 'race:finish') {
          const p = this.sessions.get(clientId);
          if (!p || this.status !== 'racing') return;
          if (!hasFinishTelemetryEvidence(p, this.trackId)) {
            sendJson(server, { type: 'error', message: 'Финиш не подтверждён телеметрией трассы' });
            return;
          }
          if (p.finishTime === null) {
            p.finishTime = validatedFinishTime(msg.finishTime, this.raceStartedAt);
            p.maxSpeedKmh = Math.max(0, Number(msg.maxSpeedKmh) || 0);
            p.tricksDone = Math.max(0, Number(msg.tricksDone) || 0);
          }
          this.broadcastRaceResults(roomCode);
        }
      } catch {
        // Ignore invalid frames
      }
    });

    server.addEventListener('close', () => {
      const player = this.sessions.get(clientId);
      if (player && this.status === 'racing') {
        player.connected = false;
        this.broadcastRoomState(roomCode);
        if (Array.from(this.sessions.values()).some((sp) => sp.connected && sp.finishTime !== null)) {
          this.broadcastRaceResults(roomCode);
        }
        return;
      }

      this.sessions.delete(clientId);
      const list = Array.from(this.sessions.values());
      if (list.length > 0 && !list.some((p) => p.id === this.hostId)) {
        this.hostId = list[0].id;
        list[0].isHost = true;
      }
      if (list.length > 0) this.broadcastRoomState(roomCode);
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private broadcastRaceResults(roomCode: string) {
    const list = Array.from(this.sessions.values());
    const sorted = [...list].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.z - a.z;
    });
    this.broadcastAll({
      type: 'room:results',
      code: roomCode,
      results: sorted.map((sp, idx) => ({
        id: sp.id,
        name: sp.name,
        handle: sp.handle,
        skinId: sp.skinId,
        finishTime: sp.finishTime,
        maxSpeedKmh: sp.maxSpeedKmh,
        tricksDone: sp.tricksDone,
        rank: idx + 1,
      })),
    });
    const connectedPlayers = list.filter((sp) => sp.connected);
    if (connectedPlayers.length > 0 && connectedPlayers.every((sp) => sp.finishTime !== null)) {
      this.status = 'lobby';
      for (const [sessionClientId, player] of this.sessions.entries()) {
        if (!player.connected) this.sessions.delete(sessionClientId);
      }
      const remaining = Array.from(this.sessions.values());
      if (remaining.length > 0 && !remaining.some((sp) => sp.id === this.hostId)) {
        this.hostId = remaining[0].id;
        remaining[0].isHost = true;
      }
      remaining.forEach((sp) => {
        sp.ready = false;
      });
      this.broadcastRoomState(roomCode);
    }
  }

  private serializePlayers() {
    return Array.from(this.sessions.values()).map((p) => ({
      id: p.id,
      name: p.name,
      handle: p.handle,
      skinId: p.skinId,
      ready: p.ready,
      isHost: p.id === this.hostId,
      connected: p.connected,
      finishTime: p.finishTime,
      maxSpeedKmh: p.maxSpeedKmh,
      tricksDone: p.tricksDone,
      z: p.z,
      x: p.x,
      y: p.y,
      vx: p.vx,
      roll: p.roll,
      flipProgress: p.flipProgress,
      nitroActive: p.nitroActive,
      speedKmh: p.speedKmh,
    }));
  }

  private broadcastAll(payload: unknown) {
    const raw = JSON.stringify(payload);
    this.sessions.forEach((p) => {
      if (p.ws.readyState === 1) p.ws.send(raw);
    });
  }

  private broadcastExcept(skipClientId: string, payload: unknown) {
    const raw = JSON.stringify(payload);
    this.sessions.forEach((p, cid) => {
      if (cid !== skipClientId && p.ws.readyState === 1) p.ws.send(raw);
    });
  }

  private broadcastRivals(skipClientId: string) {
    const now = Date.now();
    this.sessions.forEach((recipient, recCid) => {
      if (recCid === skipClientId) return;
      const rivals: Array<Record<string, unknown>> = [];
      this.sessions.forEach((other, otherCid) => {
        if (otherCid === recCid) return;
        const emoteActive = other.emote && now - other.emoteAt < 2800 ? other.emote : null;
        rivals.push({
          id: other.id,
          name: other.name,
          handle: other.handle,
          skinId: other.skinId,
          z: other.z,
          x: other.x,
          y: other.y,
          vx: other.vx,
          roll: other.roll,
          flipProgress: other.flipProgress,
          nitroActive: other.nitroActive,
          speedKmh: other.speedKmh,
          finished: other.finishTime !== null,
          finishTime: other.finishTime,
          emote: emoteActive,
          emoteAt: other.emoteAt,
        });
      });
      sendJson(recipient.ws, { type: 'race:rivals', rivals });
    });
  }

  private broadcastRoomState(code: string) {
    this.broadcastAll({
      type: 'room:state',
      room: {
        code,
        trackId: this.trackId,
        status: this.status,
        raceSeed: this.raceSeed,
        raceStartedAt: this.raceStartedAt,
        serverNow: Date.now(),
        hostId: this.hostId,
        players: this.serializePlayers(),
      },
    });
  }
}
