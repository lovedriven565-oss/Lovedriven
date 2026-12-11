import { GhostRun, GhostSample, SledSkinId, TrackModeId } from '../types/game';

interface TelegramUserRaw {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  is_premium?: boolean;
}

interface TelegramBackButton {
  show?: () => void;
  hide?: () => void;
  onClick?: (callback: () => void) => void;
  offClick?: (callback: () => void) => void;
}

interface TelegramWebApp {
  ready?: () => void;
  expand?: () => void;
  disableVerticalSwipes?: () => void;
  requestFullscreen?: () => void;
  lockOrientation?: (orientation: 'portrait' | 'landscape') => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  onEvent?: (eventType: string, callback: () => void) => void;
  offEvent?: (eventType: string, callback: () => void) => void;
  BackButton?: TelegramBackButton;
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  switchInlineQuery?: (query: string, chooseChatTypes?: string[]) => void;
  shareToStory?: (
    mediaUrl: string,
    params?: {
      text?: string;
      widget_link?: {
        url: string;
        name?: string;
      };
    }
  ) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramUserRaw;
    start_param?: string;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function isTelegramVersionAtLeast(tg: TelegramWebApp, minimum: string): boolean {
  try {
    if (typeof tg.isVersionAtLeast === 'function') {
      return tg.isVersionAtLeast(minimum);
    }
  } catch {
    // Fall through to numeric comparison
  }
  const parse = (value: string) => value.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const actual = parse(tg.version || '0.0');
  const required = parse(minimum);
  for (let i = 0; i < Math.max(actual.length, required.length); i++) {
    const a = actual[i] || 0;
    const b = required[i] || 0;
    if (a !== b) return a > b;
  }
  return true;
}

export function initTelegramApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready?.();
    tg.expand?.();
    if (isTelegramVersionAtLeast(tg, '7.7')) {
      tg.disableVerticalSwipes?.();
    }
    if (isTelegramVersionAtLeast(tg, '6.1')) {
      tg.setHeaderColor?.('#060b16');
      tg.setBackgroundColor?.('#060b16');
    }
  } catch {
    // Graceful fallback outside Telegram container
  }
  if (!isTelegramVersionAtLeast(tg, '8.0')) return;
  try {
    tg.requestFullscreen?.();
  } catch {
    // Fullscreen can be unavailable even in supported clients
  }
  try {
    tg.lockOrientation?.('portrait');
  } catch {
    // Orientation lock can require a platform-specific implementation
  }
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData || '';
}

export function getTelegramUserIdentity(): { id: string; name: string; handle: string; isTelegram: boolean } {
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
  if (tgUser) {
    const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim() || 'Райдер';
    const handle = tgUser.username ? `@${tgUser.username}` : `@id${tgUser.id}`;
    return {
      id: `tg_${tgUser.id}`,
      name: fullName,
      handle,
      isTelegram: true,
    };
  }

  let tabId = 'local_rider';
  if (typeof window !== 'undefined') {
    try {
      const existing = window.sessionStorage.getItem('ice_chute_tab_id');
      if (existing) {
        tabId = existing;
      } else {
        tabId = `rider_${Math.random().toString(36).slice(2, 7)}`;
        window.sessionStorage.setItem('ice_chute_tab_id', tabId);
      }
    } catch {
      tabId = `rider_${Math.random().toString(36).slice(2, 7)}`;
    }
  }

  return {
    id: tabId,
    name: 'Алекс Мороз',
    handle: `@${tabId.slice(0, 10)}`,
    isTelegram: false,
  };
}

export interface LaunchDeepLink {
  roomCode: string | null;
  challengeToken: string | null;
  challengeShortId: string | null;
  refId: string | null;
  trackId: TrackModeId | null;
}

export function parseLaunchDeepLink(): LaunchDeepLink {
  if (typeof window === 'undefined') {
    return { roomCode: null, challengeToken: null, challengeShortId: null, refId: null, trackId: null };
  }
  const params = new URLSearchParams(window.location.search);
  const startParam =
    getTelegramWebApp()?.initDataUnsafe?.start_param ||
    params.get('tgWebAppStartParam') ||
    params.get('startapp') ||
    '';

  let roomCode = params.get('room')?.trim().toUpperCase() || null;
  const challengeToken = params.get('challenge')?.trim() || null;
  let challengeShortId = params.get('cid')?.trim() || null;
  let refId = params.get('ref')?.trim() || null;

  if (startParam) {
    if (startParam.startsWith('room_')) {
      roomCode = startParam.slice(5).trim().toUpperCase() || roomCode;
    } else if (startParam.startsWith('c_')) {
      challengeShortId = startParam.trim();
    } else if (startParam.startsWith('ref_')) {
      refId = startParam.slice(4).trim() || refId;
    }
  }

  const rawTrackId = params.get('track')?.trim() || null;
  const trackId =
    rawTrackId === 'aurora' ||
    rawTrackId === 'peak' ||
    rawTrackId === 'canyon' ||
    rawTrackId === 'village' ||
    rawTrackId === 'expedition' ||
    rawTrackId === 'glacier'
      ? (rawTrackId as TrackModeId)
      : null;

  return { roomCode, challengeToken, challengeShortId, refId, trackId };
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'light'): void {
  try {
    const tg = getTelegramWebApp();
    if (tg && isTelegramVersionAtLeast(tg, '6.1')) tg.HapticFeedback?.impactOccurred(style);
  } catch {
    // Ignore outside TG
  }
}

export function hapticNotify(type: 'error' | 'success' | 'warning'): void {
  try {
    const tg = getTelegramWebApp();
    if (tg && isTelegramVersionAtLeast(tg, '6.1')) tg.HapticFeedback?.notificationOccurred(type);
  } catch {
    // Ignore outside TG
  }
}

export function hapticSelection(): void {
  try {
    const tg = getTelegramWebApp();
    if (tg && isTelegramVersionAtLeast(tg, '6.1')) tg.HapticFeedback?.selectionChanged();
  } catch {
    // Ignore outside TG
  }
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeChallengeToken(ghost: GhostRun): string {
  const step = Math.max(1, Math.floor(ghost.samples.length / 42));
  const compactSamples: number[] = [];
  for (let i = 0; i < ghost.samples.length; i += step) {
    const s = ghost.samples[i];
    compactSamples.push(
      Math.round(s.t * 100),
      Math.round(s.z * 10),
      Math.round(s.x * 100),
      Math.round(s.roll * 100)
    );
  }
  const last = ghost.samples[ghost.samples.length - 1];
  if (last) {
    compactSamples.push(
      Math.round(last.t * 100),
      Math.round(last.z * 10),
      Math.round(last.x * 100),
      Math.round(last.roll * 100)
    );
  }

  const payload = {
    n: ghost.racerName.slice(0, 18),
    h: ghost.handle.slice(0, 20),
    c: ghost.creatorId?.slice(0, 40),
    k: ghost.skinId,
    f: Math.round(ghost.finishTime * 100),
    d: ghost.seed,
    m: ghost.trackId || 'glacier',
    p: compactSamples,
  };
  return toBase64Url(JSON.stringify(payload));
}

const CHALLENGE_SEED_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function isValidChallengeSeed(seed: unknown): seed is string {
  return typeof seed === 'string' && CHALLENGE_SEED_PATTERN.test(seed);
}

export function decodeChallengeToken(token: string): GhostRun | null {
  try {
    const raw = JSON.parse(fromBase64Url(token));
    if (
      !raw ||
      !Array.isArray(raw.p) ||
      raw.p.length < 8 ||
      raw.p.length > 220 ||
      !isValidChallengeSeed(raw.d)
    ) {
      return null;
    }
    const finishTime = Number(raw.f) / 100;
    if (!Number.isFinite(finishTime) || finishTime < 15 || finishTime > 180) return null;
    const samples: GhostSample[] = [];
    for (let i = 0; i + 3 < raw.p.length; i += 4) {
      const sample = {
        t: raw.p[i] / 100,
        z: raw.p[i + 1] / 10,
        x: raw.p[i + 2] / 100,
        roll: raw.p[i + 3] / 100,
      };
      if (
        !Number.isFinite(sample.t) ||
        !Number.isFinite(sample.z) ||
        !Number.isFinite(sample.x) ||
        !Number.isFinite(sample.roll) ||
        sample.t < 0 ||
        sample.t > 180 ||
        sample.z < -5 ||
        sample.z > 4600 ||
        Math.abs(sample.x) > 25 ||
        Math.abs(sample.roll) > 12
      ) {
        return null;
      }
      samples.push(sample);
    }
    const skinId: SledSkinId =
      raw.k === 'classic_wood' || raw.k === 'arctic_carbon' || raw.k === 'olympic_gold' || raw.k === 'cyber_skiff'
        ? raw.k
        : 'arctic_carbon';
    return {
      id: `challenge_${raw.f}`,
      racerName: String(raw.n || 'Соперник').slice(0, 32),
      handle: String(raw.h || '@challenger').slice(0, 40),
      creatorId: typeof raw.c === 'string' && raw.c.trim() ? raw.c.slice(0, 40) : undefined,
      skinId,
      finishTime,
      seed: raw.d,
      trackId:
        raw.m === 'aurora' || raw.m === 'peak' || raw.m === 'canyon' || raw.m === 'village'
          ? raw.m
          : 'glacier',
      isChallengedFriend: true,
      samples,
    };
  } catch {
    return null;
  }
}

function buildSafeWebAppUrl(configure: (url: URL) => void): string {
  const url = new URL(window.location.origin + window.location.pathname);
  configure(url);
  return url.toString();
}

function buildTelegramStartAppUrl(startParam: string): string | null {
  const tgAppUrl = (import.meta.env.VITE_TG_APP_URL as string | undefined)?.trim();
  if (!tgAppUrl) return null;
  const sep = tgAppUrl.includes('?') ? '&' : '?';
  return `${tgAppUrl}${sep}startapp=${encodeURIComponent(startParam)}`;
}

export function buildChallengeShareUrl(ghost: GhostRun): string {
  const token = encodeChallengeToken(ghost);
  return buildSafeWebAppUrl((url) => {
    url.searchParams.set('challenge', token);
  });
}

export function buildShortChallengeShareUrl(shortId: string): string {
  return (
    buildTelegramStartAppUrl(shortId) ||
    buildSafeWebAppUrl((url) => {
      url.searchParams.set('cid', shortId);
    })
  );
}

export function buildRoomShareUrl(roomCode: string): string {
  return (
    buildTelegramStartAppUrl(`room_${roomCode}`) ||
    buildSafeWebAppUrl((url) => {
      url.searchParams.set('room', roomCode);
    })
  );
}

export function buildInviteUrl(playerId: string): string {
  return (
    buildTelegramStartAppUrl(`ref_${playerId}`) ||
    buildSafeWebAppUrl((url) => {
      url.searchParams.set('ref', playerId);
    })
  );
}

function compactGhostForUpload(ghost: GhostRun, maxSamples = 120): GhostRun {
  if (ghost.samples.length <= maxSamples) return ghost;
  const lastSample = ghost.samples[ghost.samples.length - 1];
  const stride = Math.ceil((ghost.samples.length - 1) / (maxSamples - 1));
  const samples = ghost.samples.filter((_, index) => index % stride === 0);
  if (lastSample && samples[samples.length - 1] !== lastSample) {
    if (samples.length >= maxSamples) {
      samples[samples.length - 1] = lastSample;
    } else {
      samples.push(lastSample);
    }
  }
  return { ...ghost, samples, isCompacted: true };
}

function isChallengeApiTransportSafe(urlString: string): boolean {
  try {
    const url = new URL(urlString, window.location.href);
    if (url.protocol === 'https:') return true;
    if (url.protocol !== 'http:') return false;
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export async function saveShortChallenge(ghost: GhostRun): Promise<string | null> {
  try {
    const apiBase = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '');
    const url = `${apiBase}/api/challenge`;
    const initData = isChallengeApiTransportSafe(url) ? getTelegramInitData() : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (initData) headers['X-Telegram-Init-Data'] = initData;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ playerId: ghost.creatorId, ghost: compactGhostForUpload(ghost) }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id || null;
  } catch {
    return null;
  }
}

export async function fetchShortChallenge(shortId: string): Promise<GhostRun | null> {
  try {
    const apiBase = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '');
    const res = await fetch(`${apiBase}/api/challenge/${encodeURIComponent(shortId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { ghost?: GhostRun };
    if (!data.ghost || !isValidChallengeSeed(data.ghost.seed)) return null;
    return { ...data.ghost, isChallengedFriend: true };
  } catch {
    return null;
  }
}

export function canShareToStory(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(tg?.shareToStory && isTelegramVersionAtLeast(tg, '7.8'));
}

export function shareResultToStory(input: {
  trackName: string;
  finishTime: number;
  challengeUrl: string;
}): boolean {
  const tg = getTelegramWebApp();
  if (!canShareToStory() || !tg?.shareToStory) return false;
  try {
    const isPremium = Boolean(tg.initDataUnsafe?.user?.is_premium);
    const mediaUrl = new URL(isPremium ? '/story-card-linked.png' : '/story-card.png', window.location.origin).toString();
    tg.shareToStory(mediaUrl, {
      text: `Ледяной Желоб · ${input.trackName} · ${input.finishTime.toFixed(2)}с`,
      ...(isPremium
        ? {
            widget_link: {
              url: input.challengeUrl,
              name: 'Обогнать призрака',
            },
          }
        : {}),
    });
    return true;
  } catch {
    return false;
  }
}

export function shareViaTelegram(shareUrl: string, text: string): void {
  const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(text)}`;
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(tgShareUrl);
    return;
  }
  if (navigator.share) {
    navigator.share({ title: 'Ледяной Желоб', text, url: shareUrl }).catch(() => {
      navigator.clipboard?.writeText(`${text}\n${shareUrl}`);
    });
    return;
  }
  navigator.clipboard?.writeText(`${text}\n${shareUrl}`);
}
