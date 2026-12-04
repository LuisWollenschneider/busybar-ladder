/**
 * The ladder: every player's Elo rating and record, the matches that can still be undone, and the ranking.
 *
 * A rating belongs to a name. Renaming a player in the settings starts a new player; the old name's rating stays
 * stored and comes back if the name returns.
 */

/** A player's rating and record. `last` is the rating change of their latest match, 0 before the first one. */
export type Player = { r: number; w: number; d: number; l: number; last: number };

/** The first player's score in a match: 1 won, 0.5 draw, 0 lost. */
export type Score = 0 | 0.5 | 1;

/**
 * A recorded match, with what undoing it needs: both rating changes and both players' `last` before it.
 * Tuple form keeps the stored JSON small: [a, b, score, deltaA, deltaB, lastA, lastB].
 */
export type Match = [string, string, Score, number, number, number, number];

export type Ladder = { p: Record<string, Player>; m: Match[]; n: number };

export type Options = {
  /** The K-factor: how far one match moves a rating. */
  k: number;
  /** A new player's rating. */
  start: number;
  /** A player's first PROVISIONAL_GAMES matches move their rating twice as far. */
  boost: boolean;
};

/** Matches that can be undone, newest last. */
export const UNDO_DEPTH = 20;
export const PROVISIONAL_GAMES = 10;
/** Stored players beyond this, not on the current list, are dropped. */
const MAX_STORED = 48;

export function emptyLadder(): Ladder {
  return { p: {}, m: [], n: 0 };
}

export function games(p: Player): number {
  return p.w + p.d + p.l;
}

/** The chance the first player wins (a draw counting half), from the ratings. */
export function expected(ra: number, rb: number): number {
  return 1 / (1 + Math.pow(10, (rb - ra) / 400));
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function player(ladder: Ladder, name: string, o: Options): Player {
  return ladder.p[name] ?? { r: o.start, w: 0, d: 0, l: 0, last: 0 };
}

function kFor(p: Player, o: Options): number {
  return o.boost && games(p) < PROVISIONAL_GAMES ? o.k * 2 : o.k;
}

/** What a match would do to both ratings: [change for a, change for b]. */
export function deltas(ladder: Ladder, a: string, b: string, s: Score, o: Options): [number, number] {
  const pa = player(ladder, a, o);
  const pb = player(ladder, b, o);
  const ea = expected(pa.r, pb.r);
  return [round2(kFor(pa, o) * (s - ea)), round2(kFor(pb, o) * (1 - s - (1 - ea)))];
}

function tally(p: Player, s: Score, sign: 1 | -1): void {
  if (s === 1) p.w += sign;
  else if (s === 0) p.l += sign;
  else p.d += sign;
}

/** Records a match: both ratings and records change. Returns the changes. */
export function record(ladder: Ladder, a: string, b: string, s: Score, o: Options): [number, number] {
  const [da, db] = deltas(ladder, a, b, s, o);
  const pa = { ...player(ladder, a, o) };
  const pb = { ...player(ladder, b, o) };
  ladder.m.push([a, b, s, da, db, pa.last, pb.last]);
  if (ladder.m.length > UNDO_DEPTH) ladder.m.splice(0, ladder.m.length - UNDO_DEPTH);
  pa.r = round2(pa.r + da);
  pb.r = round2(pb.r + db);
  pa.last = da;
  pb.last = db;
  tally(pa, s, 1);
  tally(pb, (1 - s) as Score, 1);
  ladder.p[a] = pa;
  ladder.p[b] = pb;
  ladder.n += 1;
  return [da, db];
}

/** Takes back the latest match; returns it, or null when there is none. */
export function undo(ladder: Ladder): Match | null {
  const m = ladder.m.pop();
  if (!m) return null;
  const [a, b, s, da, db, la, lb] = m;
  const pa = ladder.p[a];
  const pb = ladder.p[b];
  if (pa) {
    pa.r = round2(pa.r - da);
    pa.last = la;
    tally(pa, s, -1);
  }
  if (pb) {
    pb.r = round2(pb.r - db);
    pb.last = lb;
    tally(pb, (1 - s) as Score, -1);
  }
  ladder.n = Math.max(0, ladder.n - 1);
  return m;
}

/** One line of the ranking. `rank` is null for a player without a match yet. */
export type Entry = { name: string; p: Player; rank: number | null };

/**
 * The players on the list, best first: by rating, then by matches played. Players who have not played yet come last,
 * in the list's order, without a rank. Equal (rounded) ratings share a rank.
 */
export function ranking(ladder: Ladder, names: string[], o: Options): Entry[] {
  const played: Entry[] = [];
  const fresh: Entry[] = [];
  for (const name of names) {
    const p = player(ladder, name, o);
    (games(p) > 0 ? played : fresh).push({ name, p, rank: null });
  }
  played.sort((x, y) => y.p.r - x.p.r || games(y.p) - games(x.p));
  played.forEach((e, i) => {
    const prev = played[i - 1];
    e.rank = prev && Math.round(prev.p.r) === Math.round(e.p.r) ? prev.rank : i + 1;
  });
  return [...played, ...fresh];
}

export function rankOf(entries: Entry[], name: string): number | null {
  return entries.find((e) => e.name === name)?.rank ?? null;
}

/** Drops stored players no longer on the list once there are too many, so the store stays small. */
export function prune(ladder: Ladder, names: string[]): void {
  const keys = Object.keys(ladder.p);
  if (keys.length <= MAX_STORED) return;
  const keep = new Set(names);
  for (const m of ladder.m) {
    keep.add(m[0]);
    keep.add(m[1]);
  }
  for (const k of keys) if (!keep.has(k)) delete ladder.p[k];
}

/** Reads a stored ladder; anything malformed gives an empty one. */
export function parseLadder(raw: string | null): Ladder {
  if (!raw) return emptyLadder();
  try {
    const v = JSON.parse(raw) as Partial<Ladder>;
    const out = emptyLadder();
    if (v && typeof v.p === "object" && v.p) {
      for (const [k, p] of Object.entries(v.p)) {
        if (p && typeof p.r === "number" && Number.isFinite(p.r)) {
          out.p[k] = { r: p.r, w: p.w | 0, d: p.d | 0, l: p.l | 0, last: typeof p.last === "number" ? p.last : 0 };
        }
      }
    }
    if (Array.isArray(v.m)) out.m = v.m.filter((m) => Array.isArray(m) && m.length === 7).slice(-UNDO_DEPTH);
    out.n = typeof v.n === "number" ? v.n : out.m.length;
    return out;
  } catch {
    return emptyLadder();
  }
}
