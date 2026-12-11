import { SledSkinId, TrackModeId } from './game';

export interface RoomPlayerInfo {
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
  z?: number;
  x?: number;
  y?: number;
  vx?: number;
  roll?: number;
  flipProgress?: number;
  nitroActive?: boolean;
  speedKmh?: number;
}

export interface OnlineRaceRecoverySnapshot {
  z: number;
  x: number;
  vx: number;
  roll: number;
  speedKmh: number;
  raceClockSeconds: number;
}

export interface RoomStatePayload {
  code: string;
  trackId: TrackModeId;
  status: 'lobby' | 'racing' | 'results';
  raceSeed: string | null;
  raceStartedAt?: number | null;
  serverNow?: number;
  hostId: string;
  players: RoomPlayerInfo[];
}

export interface LiveRivalTelemetry {
  id: string;
  name: string;
  handle: string;
  skinId: SledSkinId;
  z: number;
  x: number;
  y: number;
  vx: number;
  roll: number;
  flipProgress: number;
  nitroActive: boolean;
  speedKmh: number;
  finished: boolean;
  finishTime: number | null;
  emote?: string | null;
  emoteAt?: number;
}

export interface RoomResultEntry {
  id: string;
  name: string;
  handle: string;
  skinId: SledSkinId;
  finishTime: number | null;
  maxSpeedKmh: number;
  tricksDone: number;
  rank: number;
}

export type ServerWsMessage =
  | { type: 'connected'; clientId: string; queueSize: number; serverNow?: number }
  | { type: 'pong'; t?: number; serverNow?: number }
  | { type: 'queue:waiting'; queueSize: number; trackId: TrackModeId }
  | { type: 'room:state'; room: RoomStatePayload }
  | { type: 'race:start'; code: string; trackId: TrackModeId; raceSeed: string; players: RoomPlayerInfo[]; raceStartedAt?: number }
  | { type: 'race:rivals'; rivals: LiveRivalTelemetry[] }
  | { type: 'race:incoming_wave'; fromId: string; fromName: string }
  | { type: 'race:emote'; fromId: string; fromName: string; emoji: string }
  | { type: 'room:results'; code: string; results: RoomResultEntry[] }
  | { type: 'error'; message: string };
