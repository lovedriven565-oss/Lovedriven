import { getTelegramUserIdentity } from '../../utils/telegram';
import { recordKey } from './logbook';
import type { Variant } from './profile';

// The hub is deliberately local-first: a finished delivery changes the next
// descent even before cloud sync. Read the same scoped books as the journal,
// never the unsigned book of another Telegram profile.
export function readBeaconRestored(): boolean {
  try {
    const { id, isTelegram } = getTelegramUserIdentity();
    const owner = isTelegram ? id : '';
    for (const variant of ['standard', 'long'] as Variant[]) {
      const raw = JSON.parse(localStorage.getItem(recordKey(variant, owner)) || 'null') as { runs?: unknown } | null;
      if (typeof raw?.runs === 'number' && raw.runs > 0) return true;
    }
  } catch {
    // Private WebViews can deny storage; the world then stays unrepaired.
  }
  return false;
}

let cached = false;
let checkedAt = -1;

// Completion is written asynchronously at the finish. Poll sparingly until
// the first restored state appears, then keep it for the lifetime of the page.
export function beaconRestored(): boolean {
  if (cached) return true;
  const now = typeof performance === 'undefined' ? Date.now() : performance.now();
  if (now - checkedAt < 250) return false;
  checkedAt = now;
  cached = readBeaconRestored();
  return cached;
}
