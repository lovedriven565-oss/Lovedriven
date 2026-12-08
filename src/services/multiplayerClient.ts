import { SledSkinId, TrackModeId } from '../types/game';
import { ServerWsMessage } from '../types/multiplayer';
import { getTelegramInitData } from '../utils/telegram';

type MessageListener = (msg: ServerWsMessage) => void;
type StatusListener = (status: 'disconnected' | 'connecting' | 'connected') => void;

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
  private manualClose = false;

  public getStatus() {
    return this.status;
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
      while (this.pendingQueue.length > 0 && socket.readyState === WebSocket.OPEN) {
        const raw = this.pendingQueue.shift();
        if (raw) socket.send(raw);
      }
    };

    socket.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as ServerWsMessage;
        this.listeners.forEach((cb) => cb(parsed));
      } catch {
        // Ignore malformed messages
      }
    };

    socket.onclose = () => {
      if (this.ws === socket) {
        this.ws = null;
      }
      this.setStatus('disconnected');
      if (!this.manualClose && this.listeners.size > 0) {
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          this.connect();
        }, 2000);
      }
    };

    socket.onerror = () => {
      // Handled by onclose
    };
  }

  public disconnect() {
    this.manualClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private send(payload: Record<string, unknown>, includeAuth = false) {
    const transportSafe = isAuthTransportSafe(this.ws?.url ?? resolveWsUrl());
    const initData = includeAuth && transportSafe ? getTelegramInitData() : '';
    const raw = JSON.stringify(initData ? { ...payload, auth: { initData } } : payload);
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.pendingQueue.push(raw);
      this.connect();
      return;
    }
    this.ws.send(raw);
  }

  public createRoom(player: { id: string; name: string; handle: string; skinId: SledSkinId }, trackId: TrackModeId) {
    this.send({ type: 'room:create', player, trackId }, true);
  }

  public joinRoom(code: string, player: { id: string; name: string; handle: string; skinId: SledSkinId }) {
    this.send({ type: 'room:join', code: code.trim().toUpperCase(), player }, true);
  }

  public joinQueue(player: { id: string; name: string; handle: string; skinId: SledSkinId }, trackId: TrackModeId) {
    this.send({ type: 'queue:join', player, trackId }, true);
  }

  public leaveQueue() {
    this.send({ type: 'queue:leave' });
  }

  public leaveRoom() {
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
