import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

interface StoredChallenge {
  ghost: unknown;
  createdAt: number;
}

const PORT = Number(process.env.PORT || 3000);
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

const rooms = new Map<string, Room>();
const clientToRoom = new Map<string, string>();
const clientSockets = new Map<string, WebSocket>();
const matchmakingQueue: Array<{ clientId: string; ws: WebSocket; player: PlayerInput; trackId: TrackModeId }> = [];
const storedChallenges = new Map<string, StoredChallenge>();
interface ReferralOpenRecord {
  openedAt: number;
  name: string | null;
  handle: string | null;
}

const referralOpens = new Map<string, Map<string, ReferralOpenRecord>>();
const challengeWrites = new Map<string, number[]>();
const CHALLENGE_MAX_BYTES = 16 * 1024;
const CHALLENGE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const CHALLENGE_RATE_WINDOW_MS = 60_000;
const CHALLENGE_RATE_LIMIT = 12;

const challengeWritesCleanup = setInterval(() => {
  const now = Date.now();
  challengeWrites.forEach((timestamps, key) => {
    const recent = timestamps.filter((at) => now - at < CHALLENGE_RATE_WINDOW_MS);
    if (recent.length === 0) {
      challengeWrites.delete(key);
    } else {
      challengeWrites.set(key, recent);
    }
  });
}, CHALLENGE_RATE_WINDOW_MS);
challengeWritesCleanup.unref?.();

interface StoredProfileRecord {
  profile: Record<string, unknown>;
  updatedAt: number;
}

const PROFILE_STORE_PATH = process.env.PROFILE_STORE_PATH
  ? path.resolve(process.env.PROFILE_STORE_PATH)
  : path.resolve(os.homedir(), '.ice-chute', 'profiles.json');
const storedProfiles = new Map<string, StoredProfileRecord>();

function loadStoredProfiles() {
  try {
    const raw = fs.readFileSync(PROFILE_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StoredProfileRecord>;
    Object.entries(parsed).forEach(([playerId, record]) => {
      if (record && typeof record === 'object' && record.profile && typeof record.profile === 'object') {
        storedProfiles.set(playerId, {
          profile: record.profile,
          updatedAt: Number(record.updatedAt) || 0,
        });
      }
    });
  } catch {
    // Missing or corrupt local dev store starts empty
  }
}

function persistStoredProfiles() {
  fs.mkdirSync(path.dirname(PROFILE_STORE_PATH), { recursive: true });
  const payload = JSON.stringify(Object.fromEntries(storedProfiles));
  const tmpPath = `${PROFILE_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, payload);
  fs.renameSync(tmpPath, PROFILE_STORE_PATH);
}

const REFERRAL_STORE_PATH = process.env.REFERRAL_STORE_PATH
  ? path.resolve(process.env.REFERRAL_STORE_PATH)
  : path.resolve(os.homedir(), '.ice-chute', 'referrals.json');

function loadStoredReferrals() {
  try {
    const raw = fs.readFileSync(REFERRAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, Record<string, number | Partial<ReferralOpenRecord>>>;
    Object.entries(parsed).forEach(([referrerId, referees]) => {
      if (!referees || typeof referees !== 'object' || Array.isArray(referees)) return;
      const entries = new Map<string, ReferralOpenRecord>();
      Object.entries(referees).forEach(([playerId, stored]) => {
        const legacyOpenedAt = typeof stored === 'number' ? stored : null;
        const objectOpenedAt = typeof stored === 'object' && stored !== null && typeof stored.openedAt === 'number' ? stored.openedAt : null;
        const openedAt = legacyOpenedAt ?? objectOpenedAt;
        if (openedAt === null || !Number.isFinite(openedAt)) return;
        entries.set(playerId, {
          openedAt,
          name: typeof stored === 'object' && typeof stored.name === 'string' ? stored.name.slice(0, 64) : null,
          handle: typeof stored === 'object' && typeof stored.handle === 'string' ? stored.handle.slice(0, 64) : null,
        });
      });
      if (entries.size > 0) referralOpens.set(referrerId, entries);
    });
  } catch {
    // Missing or corrupt local dev store starts empty
  }
}

const CHALLENGE_STORE_PATH = process.env.CHALLENGE_STORE_PATH
  ? path.resolve(process.env.CHALLENGE_STORE_PATH)
  : path.resolve(os.homedir(), '.ice-chute', 'challenges.json');

function loadStoredChallenges() {
  try {
    const raw = fs.readFileSync(CHALLENGE_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StoredChallenge>;
    const now = Date.now();
    Object.entries(parsed).forEach(([id, record]) => {
      if (!/^[a-z0-9]{4,12}$/.test(id)) return;
      const createdAt = Number(record?.createdAt);
      if (!Number.isFinite(createdAt) || now - createdAt > CHALLENGE_TTL_MS) return;
      if (!record?.ghost || typeof record.ghost !== 'object' || Array.isArray(record.ghost)) return;
      storedChallenges.set(id, { ghost: record.ghost, createdAt });
    });
  } catch {
    // Missing or corrupt local dev store starts empty
  }
}

function persistStoredChallenges() {
  fs.mkdirSync(path.dirname(CHALLENGE_STORE_PATH), { recursive: true });
  const payload = JSON.stringify(Object.fromEntries(storedChallenges));
  const tmpPath = `${CHALLENGE_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, payload);
  fs.renameSync(tmpPath, CHALLENGE_STORE_PATH);
}

function persistStoredReferrals() {
  fs.mkdirSync(path.dirname(REFERRAL_STORE_PATH), { recursive: true });
  const payload = JSON.stringify(
    Object.fromEntries(
      Array.from(referralOpens.entries()).map(([referrerId, referees]) => [
        referrerId,
        Object.fromEntries(referees),
      ])
    )
  );
  const tmpPath = `${REFERRAL_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, payload);
  fs.renameSync(tmpPath, REFERRAL_STORE_PATH);
}

function apiPlayerIdFromRequest(req: express.Request): string | null {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const playerId = typeof body.playerId === 'string' ? body.playerId.trim().slice(0, 40) : '';
  if (!playerId) return null;
  if (process.env.ALLOW_UNVERIFIED_CLIENTS === 'true') return playerId;

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;
  const initData = req.header('x-telegram-init-data') || '';
  const verifiedId = verifyTelegramInitData(initData, botToken);
  return verifiedId === playerId ? verifiedId : null;
}

function storedChallengeCreatorId(shortId: string): string | null {
  const rawId = shortId.replace(/^c_/, '').toLowerCase();
  const ghost = storedChallenges.get(rawId)?.ghost;
  if (!ghost || typeof ghost !== 'object' || Array.isArray(ghost)) return null;
  const creatorId = (ghost as Record<string, unknown>).creatorId;
  return typeof creatorId === 'string' && creatorId.trim() ? creatorId.trim().slice(0, 40) : null;
}

function verifiedReferrerIdFromRequest(req: express.Request, playerId: string): string | null {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  if (process.env.ALLOW_UNVERIFIED_CLIENTS === 'true') {
    const devReferrerId = typeof body.referrerId === 'string' ? body.referrerId.trim().slice(0, 40) : '';
    return devReferrerId || null;
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;
  const verified = parseVerifiedTelegramInitData(req.header('x-telegram-init-data') || '', botToken);
  if (!verified || verified.playerId !== playerId || !verified.startParam) return null;

  if (verified.startParam.startsWith('ref_')) {
    return verified.startParam.slice(4).trim().slice(0, 40) || null;
  }
  if (verified.startParam.startsWith('c_')) {
    return storedChallengeCreatorId(verified.startParam.trim().slice(0, 40));
  }
  return null;
}

function sanitizeProfilePayload(raw: unknown, playerId: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const profile = raw as Record<string, unknown>;
  if (profile.id !== playerId) return null;
  if (JSON.stringify(profile).length > 64 * 1024) return null;
  return profile;
}

function storedProfileSummary(playerId: string): { name: string | null; handle: string | null; bestTime: number | null } {
  const profile = storedProfiles.get(playerId)?.profile;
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
}

function isValidChallengeGhost(ghost: unknown): ghost is Record<string, unknown> {
  if (!ghost || typeof ghost !== 'object' || Array.isArray(ghost)) return false;
  if (JSON.stringify(ghost).length > CHALLENGE_MAX_BYTES) return false;
  const g = ghost as Record<string, unknown>;
  const finishTime = Number(g.finishTime);
  const samples = Array.isArray(g.samples) ? g.samples : null;
  if (
    typeof g.seed !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(g.seed) ||
    !Number.isFinite(finishTime) ||
    finishTime < 15 ||
    finishTime > 180 ||
    !samples ||
    samples.length < 8 ||
    samples.length > 180
  ) {
    return false;
  }
  return samples.every((sampleRaw) => {
    if (!sampleRaw || typeof sampleRaw !== 'object' || Array.isArray(sampleRaw)) return false;
    const sample = sampleRaw as Record<string, unknown>;
    const t = Number(sample.t);
    const z = Number(sample.z);
    const x = Number(sample.x);
    const roll = Number(sample.roll);
    return (
      Number.isFinite(t) &&
      Number.isFinite(z) &&
      Number.isFinite(x) &&
      Number.isFinite(roll) &&
      t >= 0 &&
      t <= 180 &&
      z >= -5 &&
      z <= 4600 &&
      Math.abs(x) <= 25 &&
      Math.abs(roll) <= 12
    );
  });
}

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

interface VerifiedTelegramPayload {
  playerId: string;
  startParam: string | null;
}

function parseVerifiedTelegramInitData(initData: string, botToken: string): VerifiedTelegramPayload | null {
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
    const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const actual = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
    const actualBytes = Buffer.from(actual, 'utf8');
    const hashBytes = Buffer.from(hash, 'utf8');
    if (actualBytes.length !== hashBytes.length || !crypto.timingSafeEqual(actualBytes, hashBytes)) {
      return null;
    }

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

function verifyTelegramInitData(initData: string, botToken: string): string | null {
  return parseVerifiedTelegramInitData(initData, botToken)?.playerId || null;
}

function isVerifiedPlayerMessage(msg: Record<string, unknown>, player: PlayerInput): boolean {
  if (process.env.ALLOW_UNVERIFIED_CLIENTS === 'true') return true;
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return false;
  const verifiedId = verifyTelegramInitData(telegramInitDataFromMessage(msg), botToken);
  return verifiedId === player.id;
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
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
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

function broadcastRoom(room: Room, payload: unknown, excludeClientId?: string) {
  const encoded = JSON.stringify(payload);
  room.players.forEach((p) => {
    if (excludeClientId && p.clientId === excludeClientId) return;
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(encoded);
    }
  });
}

function broadcastRoomState(room: Room) {
  broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
}

function removeFromQueue(clientId: string) {
  const idx = matchmakingQueue.findIndex((q) => q.clientId === clientId);
  if (idx !== -1) {
    matchmakingQueue.splice(idx, 1);
  }
}

function leaveCurrentRoom(clientId: string) {
  const code = clientToRoom.get(clientId);
  if (!code) return;
  clientToRoom.delete(clientId);

  const room = rooms.get(code);
  if (!room) return;

  room.players.delete(clientId);
  if (room.players.size === 0) {
    rooms.delete(code);
    return;
  }

  const remaining = Array.from(room.players.values());
  if (!remaining.some((p) => p.id === room.hostId)) {
    room.hostId = remaining[0].id;
    remaining[0].isHost = true;
  }

  // If one racer leaves a live duel, let the remaining rider finish and receive
  // server-confirmed results instead of silently invalidating their run.

  broadcastRoomState(room);
}

function handleSocketDisconnect(clientId: string) {
  const code = clientToRoom.get(clientId);
  if (!code) return;
  const room = rooms.get(code);
  const player = room?.players.get(clientId);
  if (!room || !player || room.status !== 'racing') {
    leaveCurrentRoom(clientId);
    return;
  }

  clientToRoom.delete(clientId);
  player.connected = false;
  broadcastRoomState(room);
  if (Array.from(room.players.values()).some((p) => p.connected && p.finishTime !== null)) {
    computeAndBroadcastResults(room);
  }

  const cleanupTimer = setTimeout(() => {
    const current = rooms.get(code);
    if (!current || current.status !== 'racing') return;
    if (!Array.from(current.players.values()).some((p) => p.connected)) {
      rooms.delete(code);
    }
  }, 90_000);
  cleanupTimer.unref?.();
}

function tryStartRoomRace(room: Room) {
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

  broadcastRoomState(room);
  broadcastRoom(room, {
    type: 'race:start',
    code: room.code,
    trackId: room.trackId,
    raceSeed: room.raceSeed,
    raceStartedAt: room.raceStartedAt,
    players: serializeRoom(room).players,
  });
}

function broadcastRivalsTelemetry(room: Room, senderClientId: string) {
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

function computeAndBroadcastResults(room: Room) {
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

  broadcastRoom(room, { type: 'room:results', code: room.code, results });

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
    broadcastRoomState(room);
  }
}

async function startServer() {
  loadStoredProfiles();
  loadStoredReferrals();
  loadStoredChallenges();
  const app = express();
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      queue: matchmakingQueue.length,
      challenges: storedChallenges.size,
      profiles: storedProfiles.size,
    });
  });

  app.post('/api/profile/get', (req, res) => {
    const playerId = apiPlayerIdFromRequest(req);
    if (!playerId) {
      res.status(401).json({ error: 'Telegram profile auth failed' });
      return;
    }
    const record = storedProfiles.get(playerId);
    if (!record) {
      res.json({ profile: null, updatedAt: 0 });
      return;
    }
    res.json(record);
  });

  app.post('/api/profile/save', (req, res) => {
    const playerId = apiPlayerIdFromRequest(req);
    if (!playerId) {
      res.status(401).json({ error: 'Telegram profile auth failed' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const profile = sanitizeProfilePayload(body.profile, playerId);
    if (!profile) {
      res.status(400).json({ error: 'Invalid profile payload' });
      return;
    }
    const record = { profile, updatedAt: Date.now() };
    storedProfiles.set(playerId, record);
    try {
      persistStoredProfiles();
    } catch {
      res.status(500).json({ error: 'Profile persistence failed' });
      return;
    }
    res.json(record);
  });

  app.post('/api/referral/open', (req, res) => {
    const playerId = apiPlayerIdFromRequest(req);
    if (!playerId) {
      res.status(401).json({ error: 'Telegram profile auth failed' });
      return;
    }
    const referrerId = verifiedReferrerIdFromRequest(req, playerId);
    if (!referrerId || referrerId === playerId) {
      res.status(400).json({ error: 'Invalid referrerId' });
      return;
    }
    const opens = referralOpens.get(referrerId) || new Map<string, ReferralOpenRecord>();
    const recorded = !opens.has(playerId);
    if (recorded) {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      opens.set(playerId, {
        openedAt: Date.now(),
        name: typeof body.playerName === 'string' && body.playerName.trim() ? body.playerName.trim().slice(0, 64) : null,
        handle: typeof body.playerHandle === 'string' && body.playerHandle.trim() ? body.playerHandle.trim().slice(0, 64) : null,
      });
      referralOpens.set(referrerId, opens);
      try {
        persistStoredReferrals();
      } catch {
        opens.delete(playerId);
        if (opens.size === 0) referralOpens.delete(referrerId);
        res.status(500).json({ error: 'Referral persistence failed' });
        return;
      }
    }
    res.json({ count: opens.size, recorded });
  });

  app.post('/api/referral/status', (req, res) => {
    const playerId = apiPlayerIdFromRequest(req);
    if (!playerId) {
      res.status(401).json({ error: 'Telegram profile auth failed' });
      return;
    }
    const referees = Array.from((referralOpens.get(playerId) || new Map<string, ReferralOpenRecord>()).entries())
      .map(([id, record]) => {
        const summary = storedProfileSummary(id);
        return {
          id,
          openedAt: record.openedAt,
          name: summary.name || record.name,
          handle: summary.handle || record.handle,
          bestTime: summary.bestTime,
        };
      })
      .slice(0, 50);
    res.json({ count: referralOpens.get(playerId)?.size || 0, referees });
  });

  app.post('/api/challenge', (req, res) => {
    const now = Date.now();
    const rateKey = req.ip || 'unknown';
    const recent = (challengeWrites.get(rateKey) || []).filter((at) => now - at < CHALLENGE_RATE_WINDOW_MS);
    if (recent.length >= CHALLENGE_RATE_LIMIT) {
      challengeWrites.set(rateKey, recent);
      res.status(429).json({ error: 'Too many challenges' });
      return;
    }
    recent.push(now);
    challengeWrites.set(rateKey, recent);

    const playerId = apiPlayerIdFromRequest(req);
    if (!playerId) {
      res.status(401).json({ error: 'Telegram challenge auth failed' });
      return;
    }
    const ghost = req.body?.ghost;
    if (!isValidChallengeGhost(ghost) || ghost.creatorId !== playerId) {
      res.status(400).json({ error: 'Invalid challenge payload' });
      return;
    }
    let id = makeCode(6).toLowerCase();
    while (storedChallenges.has(id)) {
      id = makeCode(6).toLowerCase();
    }
    storedChallenges.set(id, { ghost, createdAt: Date.now() });
    for (const [key, record] of storedChallenges.entries()) {
      if (now - record.createdAt > CHALLENGE_TTL_MS) storedChallenges.delete(key);
    }
    if (storedChallenges.size > 2000) {
      const oldestKey = storedChallenges.keys().next().value;
      if (oldestKey) storedChallenges.delete(oldestKey);
    }
    try {
      persistStoredChallenges();
    } catch {
      storedChallenges.delete(id);
      res.status(500).json({ error: 'Challenge persistence failed' });
      return;
    }
    res.json({ id: `c_${id}` });
  });

  app.get('/api/challenge/:id', (req, res) => {
    const rawId = String(req.params.id || '').replace(/^c_/, '').toLowerCase();
    const record = storedChallenges.get(rawId);
    if (!record || Date.now() - record.createdAt > CHALLENGE_TTL_MS) {
      if (record) {
        storedChallenges.delete(rawId);
        try {
          persistStoredChallenges();
        } catch {
          // Expired challenge remains unavailable even if cleanup cannot persist
        }
      }
      res.status(404).json({ error: 'Challenge not found' });
      return;
    }
    res.json({ ghost: record.ghost });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `cl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    clientSockets.set(clientId, ws);

    sendJson(ws, {
      type: 'connected',
      clientId,
      queueSize: matchmakingQueue.length,
      serverNow: Date.now(),
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', t: msg.t, serverNow: Date.now() });
        return;
      }

      if (type === 'room:create') {
        removeFromQueue(clientId);
        leaveCurrentRoom(clientId);

        let code = makeCode(5);
        while (rooms.has(code)) code = makeCode(5);

        const player = sanitizePlayer(msg.player, clientId);
        if (!isVerifiedPlayerMessage(msg, player)) {
          sendJson(ws, { type: 'error', message: 'Не удалось проверить Telegram initData' });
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

        room.players.set(clientId, {
          clientId,
          ws,
          ...player,
          ready: false,
          isHost: true,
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
        });

        rooms.set(code, room);
        clientToRoom.set(clientId, code);
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:join') {
        removeFromQueue(clientId);
        leaveCurrentRoom(clientId);

        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Комната ${code || '—'} не найдена` });
          return;
        }
        const player = sanitizePlayer(msg.player, clientId);
        if (!isVerifiedPlayerMessage(msg, player)) {
          sendJson(ws, { type: 'error', message: 'Не удалось проверить Telegram initData' });
          return;
        }
        if (room.players.has(clientId)) return;

        const sameProfileEntry = Array.from(room.players.entries()).find(([, existing]) => existing.id === player.id);
        if (sameProfileEntry) {
          const [previousClientId, existing] = sameProfileEntry;
          if (existing.ws !== ws) {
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
          existing.ws = ws;
          existing.connected = true;
          existing.name = player.name;
          existing.handle = player.handle;
          existing.skinId = player.skinId;
          room.players.set(clientId, existing);
          clientToRoom.set(clientId, code);
          broadcastRoomState(room);
          return;
        }
        if (room.players.size >= 4) {
          sendJson(ws, { type: 'error', message: 'Комната уже заполнена (максимум 4 игрока)' });
          return;
        }
        if (room.status === 'racing') {
          sendJson(ws, { type: 'error', message: 'Заезд в этой комнате уже идёт — дождитесь финиша' });
          return;
        }

        room.players.set(clientId, {
          clientId,
          ws,
          ...player,
          ready: false,
          isHost: false,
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
        });

        clientToRoom.set(clientId, code);
        broadcastRoomState(room);
        return;
      }

      if (type === 'queue:join') {
        leaveCurrentRoom(clientId);
        removeFromQueue(clientId);

        const player = sanitizePlayer(msg.player, clientId);
        if (!isVerifiedPlayerMessage(msg, player)) {
          sendJson(ws, { type: 'error', message: 'Не удалось проверить Telegram initData' });
          return;
        }
        const trackId = sanitizeTrack(msg.trackId);

        const matchIdx = matchmakingQueue.findIndex(
          (q) =>
            q.clientId !== clientId &&
            q.ws.readyState === WebSocket.OPEN &&
            q.trackId === trackId &&
            q.player.id !== player.id
        );

        if (matchIdx !== -1) {
          const opponent = matchmakingQueue.splice(matchIdx, 1)[0];
          let code = makeCode(5);
          while (rooms.has(code)) code = makeCode(5);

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

          const makeRoomPlayer = (
            cId: string,
            sock: WebSocket,
            pInfo: PlayerInput,
            isHost: boolean
          ): RoomPlayer => ({
            clientId: cId,
            ws: sock,
            ...pInfo,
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
          });

          room.players.set(opponent.clientId, makeRoomPlayer(opponent.clientId, opponent.ws, opponent.player, true));
          room.players.set(clientId, makeRoomPlayer(clientId, ws, player, false));

          rooms.set(code, room);
          clientToRoom.set(opponent.clientId, code);
          clientToRoom.set(clientId, code);
          broadcastRoomState(room);
          return;
        }

        matchmakingQueue.push({ clientId, ws, player, trackId });
        sendJson(ws, {
          type: 'queue:waiting',
          queueSize: matchmakingQueue.length,
          trackId,
        });
        return;
      }

      if (type === 'queue:leave') {
        removeFromQueue(clientId);
        return;
      }

      if (type === 'room:leave') {
        removeFromQueue(clientId);
        leaveCurrentRoom(clientId);
        return;
      }

      const code = clientToRoom.get(clientId);
      if (!code) return;
      const room = rooms.get(code);
      if (!room) return;
      const sender = room.players.get(clientId);
      if (!sender) return;

      if (type === 'room:set_track') {
        if (sender.id !== room.hostId || room.status === 'racing') return;
        room.trackId = sanitizeTrack(msg.trackId);
        room.players.forEach((p) => {
          p.ready = false;
        });
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:ready') {
        if (room.status === 'racing') return;
        sender.ready = Boolean(msg.ready);
        if (msg.skinId) {
          sender.skinId = sanitizeSkin(msg.skinId);
        }
        broadcastRoomState(room);
        tryStartRoomRace(room);
        return;
      }

      if (type === 'race:telemetry') {
        if (room.status !== 'racing') return;
        if (!ingestRaceTelemetry(sender, msg, room.trackId, room.raceStartedAt)) return;
        broadcastRivalsTelemetry(room, clientId);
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
            broadcastRoom(
              room,
              { type: 'race:incoming_wave', fromId: sender.id, fromName: sender.name },
              clientId
            );
          }
        } else if (kind === 'emote') {
          const emoji = String(msg.value || '🔥').slice(0, 6);
          sender.emote = emoji;
          sender.emoteAt = Date.now();
          broadcastRoom(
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
          sendJson(ws, { type: 'error', message: 'Финиш не подтверждён телеметрией трассы' });
          return;
        }
        if (sender.finishTime === null) {
          sender.finishTime = validatedFinishTime(msg.finishTime, room.raceStartedAt);
          sender.maxSpeedKmh = Math.max(0, Number(msg.maxSpeedKmh) || 0);
          sender.tricksDone = Math.max(0, Number(msg.tricksDone) || 0);
        }
        computeAndBroadcastResults(room);
      }
    });

    ws.on('close', () => {
      clientSockets.delete(clientId);
      removeFromQueue(clientId);
      handleSocketDisconnect(clientId);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1y',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ice Chute server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
