import { SledSkinId, TrackModeId } from '../types/game';
import { ServerWsMessage } from '../types/multiplayer';
import { getTelegramInitData } from '../utils/telegram';

type MessageListener = (msg: ServerWsMessage) => void;
type StatusListener = (status: 'disconnected' | 'connecting' | 'connected') => void;
type DesiredRoom = {
  kind: 'create' | 'join';
  code: string | null;
  trackId: TrackModeId | null;
  player: { id: string; name: string; handle: string; skinId: SledSkinId };
};


const ROOM_RECOVERY_KEY = 'ice_chute_room_recovery_v1';
const ROOM_RECOVERY_MAX_AGE_MS = 120_000;

function writeRoomRecovery(code: string) {
  try {
    window.localStorage.setItem(ROOM_RECOVERY_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // Recovery is best-effort only.
  }
}

function clearRoomRecovery(code?: string) {
  try {
    const raw = window.localStorage.getItem(ROOM_RECOVERY_KEY);
    if (!raw) return;
    if (code) {
      const parsed = JSON.parse(raw) as { code?: string };
      if (parsed.code !== code) return;
    }
    window.localStorage.removeItem(ROOM_RECOVERY_KEY);
  } catch {
    // Recovery is best-effort only.
  }
}

export function getRecoverableRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ROOM_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: string; at?: number };
    if (!parsed.code || !parsed.at || Date.now() - parsed.at > ROOM_RECOVERY_MAX_AGE_MS) {
      window.localStorage.removeItem(ROOM_RECOVERY_KEY);
      return null;
    }
    return parsed.code;
  } catch {
    return null;
  }
}

function resolveWsUrl(): string {
  const envUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (envUrl) return envUrl;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function isAuthTransportSafe(urlString: string): boolean {
  try {
    const url = new URL(urlString, window.location.href);
    if (url.protocol === 'wss:') return true;
    if (url.protocol !== 'ws:') return false;
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
  private listeners = new Set<MessageListener>();
  private statusListeners = new Set<StatusListener>();
  private pendingQueue: string[] = [];
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private lastServerMessageAt = 0;
  private manualClose = false;
  private desiredRoom: DesiredRoom | null = null;
  private desiredRoomDirty = false;
  private serverClockOffsetMs: number | null = null;
  private bestPingRttMs = Number.POSITIVE_INFINITY;

  public getStatus() {
    return this.status;
  }

  public estimateServerNow(): number | null {
    return this.serverClockOffsetMs === null ? null : Date.now() + this.serverClockOffsetMs;
  }

  private setStatus(next: 'disconnected' | 'connecting' | 'connected') {
    this.status = next;
    this.statusListeners.forEach((cb) => cb(next));
  }

  public subscribe(cb: MessageListener): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public subscribeStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  private clearHeartbeat() {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private handleSocketClose(socket: WebSocket) {
    if (this.ws !== socket) return;
    this.ws = null;
    this.clearHeartbeat();
    if (this.desiredRoom) this.desiredRoomDirty = true;
    this.setStatus('disconnected');
    if (!this.manualClose && this.listeners.size > 0) {
      if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = window.setTimeout(() => {
        this.connect();
      }, 2000);
    }
  }

  private startHeartbeat(socket: WebSocket) {
    this.clearHeartbeat();
    this.lastServerMessageAt = Date.now();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws !== socket || socket.readyState !== WebSocket.OPEN) return;
      const silenceMs = Date.now() - this.lastServerMessageAt;
      if (silenceMs > 12_000) {
        this.handleSocketClose(socket);
        try {
          socket.close();
        } catch {
          // The socket is already being discarded.
        }
        return;
      }
      if (silenceMs > 4_500) {
        try {
          socket.send(JSON.stringify({ type: 'ping', t: Date.now() }));
        } catch {
          this.handleSocketClose(socket);
        }
      }
    }, 2000);
  }

  public connect() {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manualClose = false;
    this.setStatus('connecting');

    const socket = new WebSocket(resolveWsUrl());
    this.ws = socket;

    socket.onopen = () => {
      this.setStatus('connected');
      this.startHeartbeat(socket);
      try {
        socket.send(JSON.stringify({ type: 'ping', t: Date.now() }));
      } catch {
        // Clock sync is best-effort; the heartbeat will retry later.
      }
      if (this.desiredRoomDirty) {
        const resumePayload = this.desiredRoomPayload();
        if (resumePayload) {
          socket.send(this.encodePayload(resumePayload, true));
        }
      }
      while (this.pendingQueue.length > 0 && socket.readyState === WebSocket.OPEN) {
        const raw = this.pendingQueue.shift();
        if (raw) socket.send(raw);
      }
    };

    socket.onmessage = (evt) => {
      this.lastServerMessageAt = Date.now();
      try {
        const parsed = JSON.parse(String(evt.data)) as ServerWsMessage;
        if (parsed.type === 'connected' && this.serverClockOffsetMs === null && typeof parsed.serverNow === 'number') {
          this.serverClockOffsetMs = parsed.serverNow - Date.now();
        }
        if (
          parsed.type === 'pong' &&
          typeof parsed.t === 'number' &&
          typeof parsed.serverNow === 'number' &&
          Number.isFinite(parsed.t) &&
          Number.isFinite(parsed.serverNow)
        ) {
          const now = Date.now();
          const rttMs = Math.max(0, now - parsed.t);
          if (this.serverClockOffsetMs === null || rttMs <= this.bestPingRttMs + 35) {
            this.bestPingRttMs = Math.min(this.bestPingRttMs, rttMs);
            this.serverClockOffsetMs = parsed.serverNow + rttMs / 2 - now;
          }
        }
        if (parsed.type === 'room:state') {
          if (parsed.room.status === 'racing') {
            writeRoomRecovery(parsed.room.code);
          } else {
            clearRoomRecovery(parsed.room.code);
          }
          if (this.desiredRoom) {
            this.desiredRoom.code = parsed.room.code;
            this.desiredRoomDirty = false;
          }
        }
        if (parsed.type === 'error' && this.desiredRoom) {
          if (parsed.message.includes('Этот профиль уже участвует')) {
            this.desiredRoom = null;
            this.desiredRoomDirty = false;
            this.disconnect();
          } else if (
            parsed.message.includes('не найдена') ||
            parsed.message.includes('уже заполнена') ||
            parsed.message.includes('уже идёт')
          ) {
            clearRoomRecovery(this.desiredRoom.code || undefined);
            this.desiredRoom = null;
            this.desiredRoomDirty = false;
          }
        }
        if (parsed.type === 'room:results') {
          clearRoomRecovery(parsed.code);
        }
        this.listeners.forEach((cb) => cb(parsed));
      } catch {
        // Ignore malformed messages
      }
    };

    socket.onclose = () => {
      this.handleSocketClose(socket);
    };

    socket.onerror = () => {
      // Handled by onclose
    };
  }

  public disconnect() {
    this.manualClose = true;
    clearRoomRecovery(this.desiredRoom?.code || undefined);
    this.desiredRoom = null;
    this.desiredRoomDirty = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearHeartbeat();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private encodePayload(payload: Record<string, unknown>, includeAuth = false): string {
    const transportSafe = isAuthTransportSafe(this.ws?.url ?? resolveWsUrl());
    const initData = includeAuth && transportSafe ? getTelegramInitData() : '';
    return JSON.stringify(initData ? { ...payload, auth: { initData } } : payload);
  }

  private desiredRoomPayload(): Record<string, unknown> | null {
    if (!this.desiredRoom) return null;
    if (this.desiredRoom.kind === 'create' && !this.desiredRoom.code) {
      return { type: 'room:create', player: this.desiredRoom.player, trackId: this.desiredRoom.trackId };
    }
    if (!this.desiredRoom.code) return null;
    return { type: 'room:join', code: this.desiredRoom.code, player: this.desiredRoom.player };
  }

  private send(payload: Record<string, unknown>, includeAuth = false) {
    const raw = this.encodePayload(payload, includeAuth);
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (payload.type !== 'room:create' && payload.type !== 'room:join') {
        this.pendingQueue.push(raw);
      }
      this.connect();
      return;
    }
    this.ws.send(raw);
  }

  public createRoom(player: { id: string; name: string; handle: string; skinId: SledSkinId }, trackId: TrackModeId) {
    this.desiredRoom = { kind: 'create', code: null, trackId, player };
    this.desiredRoomDirty = true;
    this.send({ type: 'room:create', player, trackId }, true);
  }

  public joinRoom(code: string, player: { id: string; name: string; handle: string; skinId: SledSkinId }) {
    const normalizedCode = code.trim().toUpperCase();
    this.desiredRoom = { kind: 'join', code: normalizedCode, trackId: null, player };
    this.desiredRoomDirty = true;
    this.send({ type: 'room:join', code: normalizedCode, player }, true);
  }

  public joinQueue(player: { id: string; name: string; handle: string; skinId: SledSkinId }, trackId: TrackModeId) {
    this.send({ type: 'queue:join', player, trackId }, true);
  }

  public leaveQueue() {
    this.send({ type: 'queue:leave' });
  }

  public leaveRoom() {
    clearRoomRecovery(this.desiredRoom?.code || undefined);
    this.desiredRoom = null;
    this.desiredRoomDirty = false;
    this.send({ type: 'room:leave' });
  }

  public setTrack(trackId: TrackModeId) {
    this.send({ type: 'room:set_track', trackId });
  }

  public setReady(ready: boolean, skinId: SledSkinId) {
    this.send({ type: 'room:ready', ready, skinId });
  }

  public sendTelemetry(data: {
    z: number;
    x: number;
    y: number;
    vx: number;
    roll: number;
    flipProgress: number;
    nitroActive: boolean;
    speedKmh: number;
  }) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'race:telemetry', ...data }));
  }

  public sendEvent(kind: 'frost_wave' | 'emote', value?: string) {
    this.send({ type: 'race:event', kind, value });
  }

  public sendFinish(finishTime: number, maxSpeedKmh: number, tricksDone: number) {
    this.send({ type: 'race:finish', finishTime, maxSpeedKmh, tricksDone });
  }
}

export const multiplayerClient = new MultiplayerClient();
