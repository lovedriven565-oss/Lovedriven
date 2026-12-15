import { PlayerProfile } from '../types/game';
import { getTelegramInitData } from '../utils/telegram';

export interface RemoteProfileRecord {
  profile: PlayerProfile;
  updatedAt: number;
}

export interface ServerProfileLoadResult {
  record: RemoteProfileRecord | null;
  failed: boolean;
}

function resolveApiBaseUrl(): string {
  const explicit = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const wsUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (wsUrl) {
    try {
      const url = new URL(wsUrl, window.location.href);
      url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
      url.pathname = url.pathname.replace(/\/ws\/?$/, '');
      url.search = '';
      url.hash = '';
      return url.toString().replace(/\/+$/, '');
    } catch {
      // Fall through to same-origin API
    }
  }
  return window.location.origin;
}

function isApiTransportSafe(urlString: string): boolean {
  try {
    const url = new URL(urlString, window.location.href);
    if (url.protocol === 'https:') return true;
    if (url.protocol !== 'http:') return false;
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

async function postProfileApi<T>(path: string, payload: Record<string, unknown>): Promise<T | null> {
  try {
    const baseUrl = resolveApiBaseUrl();
    const url = `${baseUrl}${path}`;
    const initData = isApiTransportSafe(url) ? getTelegramInitData() : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (initData) headers['X-Telegram-Init-Data'] = initData;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 2500);
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timeout));
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function loadServerProfile(playerId: string): Promise<ServerProfileLoadResult> {
  const payload = await postProfileApi<{ profile: PlayerProfile | null; updatedAt: number }>(
    '/api/profile/get',
    { playerId }
  );
  if (!payload) {
    return { record: null, failed: true };
  }
  if (!payload.profile) {
    return { record: null, failed: false };
  }
  return {
    record: {
      profile: payload.profile,
      updatedAt: Number(payload.updatedAt) || 0,
    },
    failed: false,
  };
}

export async function saveServerProfile(profile: PlayerProfile): Promise<RemoteProfileRecord | null> {
  return postProfileApi<RemoteProfileRecord>('/api/profile/save', {
    playerId: profile.id,
    profile,
  });
}

export async function reportReferralOpen(playerId: string, referrerId: string): Promise<boolean> {
  const result = await postProfileApi<{ recorded?: boolean }>('/api/referral/open', {
    playerId,
    referrerId,
  });
  return result?.recorded === true;
}

export async function loadReferralCount(playerId: string): Promise<number | null> {
  const result = await postProfileApi<{ count?: number }>('/api/referral/status', { playerId });
  return typeof result?.count === 'number' ? result.count : null;
}

export interface RemoteBeaconBook {
  best: number;
  runs: number;
  stamps: boolean[];
}

export async function loadBeaconBooks(playerId: string): Promise<Record<string, RemoteBeaconBook> | null> {
  const result = await postProfileApi<{ books?: Record<string, RemoteBeaconBook> }>('/api/beacon/get', { playerId });
  return result?.books ?? null;
}

export async function saveBeaconBook(
  playerId: string,
  variant: 'standard' | 'long',
  book: RemoteBeaconBook
): Promise<Record<string, RemoteBeaconBook> | null> {
  const result = await postProfileApi<{ books?: Record<string, RemoteBeaconBook> }>('/api/beacon/save', {
    playerId,
    variant,
    book,
  });
  return result?.books ?? null;
}
