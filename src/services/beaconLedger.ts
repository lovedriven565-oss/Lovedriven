// The browser, development server and ProfileDO share the wire format.
// A v1 book is a historical total. A new delivery has a stable receipt ID,
// including when a timeout hides a successful write from the client.
export type RouteId = 'standard' | 'long';
export interface BeaconBook { best: number; runs: number; stamps: boolean[] }
export type Books = Partial<Record<RouteId, BeaconBook>>;
export interface BeaconRecord { books: Books; updatedAt: number }
export interface BeaconReply extends BeaconRecord { version: 2 }
export interface BeaconWrite { variant: RouteId; book: BeaconBook; deliveryIds: string[] }

export const batchSize = 32;
export const validReceipt = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const marks = (route: RouteId, values?: unknown[]) =>
  Array.from({ length: route === 'long' ? 6 : 5 }, (_, i) => values?.[i] === true);

export function emptyBook(route: RouteId): BeaconBook {
  return { best: 0, runs: 0, stamps: marks(route) };
}

export function parseBook(route: RouteId, raw: unknown): BeaconBook | null {
  if (!raw || typeof raw !== 'object') return null;
  const { best, runs, stamps } = raw as Partial<BeaconBook>;
  if (typeof best !== 'number' || !Number.isFinite(best) || best <= 0 ||
      typeof runs !== 'number' || !Number.isSafeInteger(runs) || runs <= 0) return null;
  return { best, runs, stamps: marks(route, Array.isArray(stamps) ? stamps : []) };
}

export function parseWrite(body: Record<string, unknown>): BeaconWrite | null {
  const { variant, deliveryIds = [] } = body;
  if (variant !== 'standard' && variant !== 'long') return null;
  const book = parseBook(variant, body.book);
  const values = (body.book as Partial<BeaconBook> | null)?.stamps;
  if (!book || book.best > 6000 || book.runs > 100_000 || !Array.isArray(values) ||
      values.length > 6 || !values.every(v => typeof v === 'boolean') ||
      !Array.isArray(deliveryIds) || deliveryIds.length > Math.min(batchSize, book.runs) ||
      !deliveryIds.every(validReceipt) || new Set(deliveryIds).size !== deliveryIds.length) return null;
  return { variant, book, deliveryIds };
}

export function reply(record?: BeaconRecord): BeaconReply {
  const books: Books = {};
  for (const route of ['standard', 'long'] as const) {
    const book = parseBook(route, record?.books?.[route]);
    if (book) books[route] = book;
  }
  return { version: 2, books, updatedAt: record?.updatedAt || 0 };
}

export function mergeBooks(a: BeaconBook, b: BeaconBook): BeaconBook {
  return {
    best: a.best && b.best ? Math.min(a.best, b.best) : a.best || b.best,
    runs: Math.max(a.runs, b.runs),
    stamps: a.stamps.map((won, i) => won || b.stamps[i] === true),
  };
}

export function receiptKey(route: RouteId, id: string) {
  return 'beacon:' + route + ':' + id;
}

// Call inside a single transaction with both the book and its receipts.
// Only the confirmed historical floor uses max. Each unseen ID adds one
// even if two devices both started at precisely the same total.
export function applyWrite(previous: BeaconRecord | undefined, write: BeaconWrite, unseen: number): BeaconRecord {
  const { books } = reply(previous);
  const { variant, book, deliveryIds } = write;
  const historical = { ...book, runs: book.runs - deliveryIds.length };
  const total = mergeBooks(books[variant] ?? emptyBook(variant), historical);
  total.runs += unseen;
  books[variant] = total;
  return { books, updatedAt: Date.now() };
}
