/**
 * What the two displays show. Every element has a stable id, so the screen sends only what changed: scrolling the
 * ranking usually changes a name, a rating's digits and the scrollbar.
 *
 * Front, 72x16 in color:
 *   ranking   a medal with the rank on the left (the leader's gold one glints), the name over the rating in big
 *             outlined digits, the last match's rating change and the record on the right, a scrollbar at the edge
 *   versus    blue side against red side with a bright slash between them: picking the two players, then the result,
 *             which lights up the winner's side and shows both rating changes
 *   splash    a match recorded: a glossy badge, green for a win, blue for a draw, confetti for a new leader
 * Back, 160x80 in gray: the ranking as a table, or the match's odds and stakes.
 */

import type { Entry } from "./elo.ts";
import { games } from "./elo.ts";
import { textWidth } from "./fonts.ts";
import { pixelText } from "./pixeltext.ts";
import { CROWN, MEDALS } from "./sprites.ts";

export type Element = Record<string, unknown> & { id: string };

const WHITE = "#FFFFFFFF";
const DIM = "#9AA4B4FF";
const FAINT = "#4A5470FF";
const GOLD = "#FFC21AFF";
const ORANGE = "#FF9A1FFF";
const MINT = "#D8FFE6FF";
const CYAN = "#5AD8FFFF";
const LOSER = "#7A7A7AFF";
/** Also the LED's blink for a win. */
export const UP = "#2FD46BFF";
const DOWN = "#FF4A3AFF";
/** Also the LED's blink for a draw. */
export const EVEN = "#5A8AFFFF";
/** Also the LED's blink for a new leader. */
export const LEADER = GOLD;
const PLATE = "#000000B0";

const W = 72;
const MID = 36;

const text = (id: string, t: string, font: string, color: string, x: number, y: number, align = "top_left", z = 3): Element => ({
  id, type: "text", text: t, font, color, x, y, align, z_index: z,
});

/** Text that scrolls when wider than `width`, else sits as `align` says at `x` (the box's left edge when scrolling). */
function fitText(id: string, t: string, font: "tiny" | "small", color: string, x: number, y: number, width: number, align: string, z = 3): Element {
  if (textWidth(t, font) <= width) return text(id, t, font, color, x, y, align, z);
  const left = align === "top_mid" ? x - Math.floor(width / 2) : align === "top_right" ? x - width : x;
  return { ...text(id, t, font, color, left, y, "top_left", z), width, scroll_rate: 700, scroll_start_delay: 1000, scroll_repeat_delay: 1200 };
}

const rect = (id: string, x: number, y: number, width: number, height: number, color: string, z = 1): Element => ({
  id, type: "rectangle", x, y, width, height, fill: "solid", fill_colors: [color], border_width: 0, z_index: z,
});

const anim = (id: string, name: string, x: number, y: number, loop: boolean, z: number): Element => ({
  id, type: "animation", path: `animations/${name}.anim`, x, y, align: "top_left", loop, z_index: z,
});

const xpm = (id: string, data: string, x: number, y: number, z = 3): Element => ({
  id, type: "xpmbitmap", data, x, y, align: "top_left", z_index: z,
});

const image = (id: string, name: string, z = 0): Element => ({
  id, type: "image", path: `images/${name}.png`, x: 0, y: 0, align: "top_left", z_index: z,
});

/** A rating change as shown: "+12", "-8", "0". */
export function signed(x: number): string {
  const r = Math.round(x);
  return r > 0 ? `+${r}` : String(r);
}

const deltaColor = (x: number) => (Math.round(x) > 0 ? UP : Math.round(x) < 0 ? DOWN : DIM);

function record(e: Entry): string {
  return `${e.p.w}-${e.p.d}-${e.p.l}`;
}

// ---- front: the ranking

/** The medal for a rank, and the colour of the number on it. */
function medal(rank: number | null): { data: string; ink: string } {
  if (rank === 1) return { data: MEDALS.gold, ink: "#5A3A00FF" };
  if (rank === 2) return { data: MEDALS.silver, ink: "#1A222CFF" };
  if (rank === 3) return { data: MEDALS.bronze, ink: "#2A0E00FF" };
  return { data: MEDALS.plain, ink: rank === null ? FAINT : WHITE };
}

/** One player of the ranking, `index` of `count`. */
export function frontRanking(e: Entry, index: number, count: number): Element[] {
  const m = medal(e.rank);
  const leader = e.rank === 1;
  const els: Element[] = [image("bg", "ladder"), xpm("md", m.data, 1, 1, 2)];
  // Medals hang from a ribbon: their number sits lower than a plain disk's would look centred.
  const num = e.rank === null ? "-" : String(e.rank);
  els.push(text("mn", num, num.length > 1 ? "tiny" : "small", m.ink, 7, num.length > 1 ? 8 : 6, "top_mid", 4));
  if (leader) els.push(anim("gl", "glint", 1, 1, true, 3));

  els.push(fitText("nm", e.name, "tiny", leader ? GOLD : WHITE, 16, 0, 54, "top_left"));
  const rating = String(Math.round(e.p.r));
  const t = pixelText(rating, leader ? "#FFE08A" : "#FFFFFF", "#000000");
  t.pieces.forEach((p, i) => els.push(xpm(`r${i}`, p.data, 15 + p.dx, 5)));

  // Right of the rating: the last match's change over the record.
  const right = 69;
  const room = right - (15 + t.width + 1);
  if (games(e.p) === 0) {
    els.push(text("dl", "NEW", "tiny", CYAN, right, 6, "top_right"));
  } else {
    els.push(text("dl", signed(e.p.last), "tiny", deltaColor(e.p.last), right, 6, "top_right"));
    const rec = record(e);
    els.push(text("rc", textWidth(rec, "tiny") <= room ? rec : `${games(e.p)}G`, "tiny", DIM, right, 11, "top_right"));
  }

  // The scrollbar: where this player is in the list.
  if (count > 1) {
    const th = Math.max(2, Math.round(16 / count));
    const ty = Math.round((index * (16 - th)) / (count - 1));
    els.push(rect("sbt", W - 1, 0, 1, 16, "#1A2440FF", 1));
    els.push(rect("sb", W - 1, ty, 1, th, index === 0 ? GOLD : DIM, 2));
  }
  return els;
}

/** Fewer than two names in the settings. */
export function frontEmpty(): Element[] {
  return [
    image("bg", "ladder"),
    xpm("md", MEDALS.gold, 1, 1, 2),
    anim("gl", "glint", 1, 1, true, 3),
    text("nm", "LADDER", "small", GOLD, 16, 0),
    fitText("hint", "ADD PLAYERS IN THE APP'S SETTINGS, SEPARATED BY COMMAS", "tiny", DIM, 16, 10, 55, "top_left"),
  ];
}

// ---- front: versus

/** One side of the versus screen. `delta` (once a result is picked) replaces the rating. */
export type Side = { name: string; rating: number; delta: number | null };

export type Versus = {
  a: Side;
  b: Side | null;
  /** The side the wheel changes; null on the result step. */
  active: "a" | "b" | null;
  /** The result: -1 the left player won, 0 draw, 1 the right player won; null not picked yet. */
  pick: -1 | 0 | 1 | null;
};

/** The halves' centres and widths: the slash leans, so the name row and the rating row differ. */
const HALF = {
  a: { name: [17, 32], low: [16, 30], arrows: [1, 31] },
  b: { name: [56, 30], low: [55, 30], arrows: [39, 71] },
} as const;

function side(key: "a" | "b", s: Side | null, v: Versus): Element[] {
  const h = HALF[key];
  const els: Element[] = [];
  if (!s) {
    els.push(text(`${key}n`, "?", "small", DIM, h.name[0], 0, "top_mid"));
    return els;
  }
  const won = v.pick !== null && v.pick !== 0 && (v.pick === -1) === (key === "a");
  const lost = v.pick !== null && v.pick !== 0 && !won;
  const color = won ? GOLD : lost ? LOSER : WHITE;
  const [cx, width] = h.name;
  if (textWidth(s.name, "small") <= width) els.push(text(`${key}n`, s.name, "small", color, cx, 0, "top_mid"));
  else els.push(fitText(`${key}n`, s.name, "tiny", color, cx, 1, width, "top_mid"));

  const low = s.delta === null ? String(Math.round(s.rating)) : signed(s.delta);
  const lowColor = s.delta === null ? DIM : deltaColor(s.delta);
  els.push(text(`${key}r`, low, "tiny", lowColor, h.low[0], 10, "top_mid"));
  if (v.active === key) {
    els.push(text(`${key}al`, "<", "tiny", ORANGE, h.arrows[0], 10, "top_left"));
    els.push(text(`${key}ar`, ">", "tiny", ORANGE, h.arrows[1], 10, "top_right"));
  }
  if (won) els.push(xpm(`${key}c`, CROWN, key === "a" ? 1 : W - 8, 10, 4));
  return els;
}

export function frontVersus(v: Versus): Element[] {
  const bg = v.pick === -1 ? "vs_left" : v.pick === 1 ? "vs_right" : v.pick === 0 ? "vs_draw" : "vs";
  const els: Element[] = [image("bg", bg), ...side("a", v.a, v), ...side("b", v.b, v)];
  if (v.pick === 0) {
    els.push(rect("mp", MID - 10, 9, 20, 7, PLATE, 3));
    els.push(text("mt", "DRAW", "tiny", GOLD, MID, 10, "top_mid", 4));
  } else if (v.active === null && v.pick === null) {
    // Who won? The wheel points at the winner.
    els.push(text("wl", "<", "tiny", ORANGE, 1, 10, "top_left"));
    els.push(text("wr", ">", "tiny", ORANGE, W - 1, 10, "top_right"));
    els.push(rect("mp", MID - 4, 9, 7, 7, PLATE, 3));
    els.push(text("mt", "?", "tiny", ORANGE, MID, 10, "top_mid", 4));
  }
  return els;
}

// ---- front: a match recorded

export type Splash = {
  kind: "win" | "draw" | "leader";
  winner: string;
  loser: string;
  winnerRating: number;
  winnerDelta: number;
  loserDelta: number;
  winnerRank: number | null;
};

export function frontSplash(s: Splash): Element[] {
  if (s.kind === "draw") {
    const line = `${s.winner} ${signed(s.winnerDelta)}  ${s.loser} ${signed(s.loserDelta)}`;
    return [
      anim("bgs", "draw", 0, 0, false, 0),
      text("s1", "DRAW", "small", WHITE, MID, 0, "top_mid"),
      fitText("s2", line, "tiny", "#D8E4FFFF", MID, 10, 66, "top_mid"),
    ];
  }
  const detail = `${Math.round(s.winnerRating)} (${signed(s.winnerDelta)})${s.winnerRank ? `  #${s.winnerRank}` : ""}`;
  if (s.kind === "leader") {
    return [
      anim("bgs", "leader", 0, 0, true, 0),
      xpm("c1", CROWN, 3, 5),
      xpm("c2", CROWN, W - 10, 5),
      fitText("s1", `${s.winner} IS #1`, "small", GOLD, MID, 0, 54, "top_mid"),
      rect("s2p", MID - 18, 9, 36, 6, "#120C02E0", 2),
      text("s2", `${Math.round(s.winnerRating)} (${signed(s.winnerDelta)})`, "tiny", WHITE, MID, 9, "top_mid"),
    ];
  }
  return [
    anim("bgs", "win", 0, 0, false, 0),
    fitText("s1", `${s.winner} WINS`, "small", WHITE, MID, 0, 66, "top_mid"),
    fitText("s2", detail, "tiny", MINT, MID, 10, 66, "top_mid"),
  ];
}

// ---- front: questions

export function frontConfirm(kind: "undo" | "reset", detail: string): Element[] {
  const color = kind === "undo" ? ORANGE : DOWN;
  return [
    image("bg", "ladder"),
    rect("cb", 0, 0, W, 16, kind === "undo" ? "#2A1600C0" : "#2A0006C0", 1),
    rect("ce", 0, 0, 2, 16, color, 2),
    text("q1", kind === "undo" ? "UNDO LAST MATCH?" : "RESET THE LADDER?", "tiny", color, 5, 0),
    fitText("q2", detail, "small", WHITE, 5, 6, 66, "top_left"),
  ];
}

// ---- back display: 160x80 gray, the right 12 px are the firmware's status bar

const BACK_W = 148;
const b = (e: Element): Element => ({ ...e, display: "back" });
const ROWS = 5;

/** The ranking as a table, `highlight` marked. */
export function backTable(entries: Entry[], highlight: number, title: string, note: string): Element[] {
  const els: Element[] = [
    b(text("Bh", title, "bold", WHITE, 2, 1)),
    b(text("Bn", note, "small", DIM, BACK_W - 2, 2, "top_right")),
    b(rect("Bl", 2, 14, BACK_W - 4, 1, FAINT)),
  ];
  const start = Math.max(0, Math.min(highlight - 2, entries.length - ROWS));
  for (let row = 0; row < ROWS; row += 1) {
    const i = start + row;
    const e = entries[i];
    if (!e) continue;
    const y = 17 + row * 12;
    const on = i === highlight;
    const ink = on ? "#000000FF" : WHITE;
    const soft = on ? "#000000FF" : DIM;
    if (on) els.push(b(rect(`Bs`, 0, y - 1, BACK_W, 12, WHITE, 1)));
    els.push(b(text(`Bk${row}`, e.rank === null ? "-" : String(e.rank), "small", soft, 14, y + 1, "top_right")));
    els.push(b(text(`Bm${row}`, e.name, "normal", ink, 19, y)));
    const rec = games(e.p) === 0 ? "NEW" : record(e);
    els.push(b(text(`Bw${row}`, rec, "small", soft, 112, y + 1, "top_right")));
    els.push(b(text(`Br${row}`, String(Math.round(e.p.r)), "bold", ink, BACK_W - 2, y, "top_right")));
  }
  if (entries.length > ROWS) {
    const th = Math.max(4, Math.round((60 * ROWS) / entries.length));
    const ty = 16 + Math.round((start * (60 - th)) / (entries.length - ROWS));
    els.push(b(rect("Bsb", BACK_W - 1, ty, 1, th, DIM, 2)));
  }
  return els;
}

/** The result step: both players' ratings, the odds, and what each outcome would do. */
export function backStakes(a: Side, b2: Side, chance: number, stakes: Array<[string, number, number]>): Element[] {
  const pct = Math.round(chance * 100);
  const els: Element[] = [
    b(text("Bh", "WHO WON?", "bold", WHITE, 2, 1)),
    b(text("Bn", "WHEEL  OK", "small", DIM, BACK_W - 2, 2, "top_right")),
    b(rect("Bl", 2, 14, BACK_W - 4, 1, FAINT)),
    b(text("Ba", a.name, "normal", WHITE, 2, 17)),
    b(text("Bb", b2.name, "normal", WHITE, BACK_W - 2, 17, "top_right")),
    // The odds as a bar: the left player's share.
    b(rect("Bo0", 2, 31, BACK_W - 4, 4, FAINT)),
    b(rect("Bo1", 2, 31, Math.max(1, Math.round(((BACK_W - 4) * pct) / 100)), 4, WHITE, 2)),
    b(text("Bp0", `${pct}%`, "small", DIM, 2, 37)),
    b(text("Bp1", `${100 - pct}%`, "small", DIM, BACK_W - 2, 37, "top_right")),
    b(text("Bpm", "CHANCE", "small", DIM, BACK_W / 2, 37, "top_mid")),
  ];
  stakes.forEach(([label, da, db], i) => {
    const y = 50 + i * 10;
    els.push(b(text(`Bx${i}`, signed(da), "small", WHITE, 2, y)));
    els.push(b(text(`By${i}`, label, "small", DIM, BACK_W / 2, y, "top_mid")));
    els.push(b(text(`Bz${i}`, signed(db), "small", WHITE, BACK_W - 2, y, "top_right")));
  });
  return els;
}

/** Back display text: a heading and a few lines. */
export function backLines(title: string, lines: string[]): Element[] {
  const els: Element[] = [b(text("Bh", title, "bold", WHITE, 2, 1)), b(rect("Bl", 2, 14, BACK_W - 4, 1, FAINT))];
  lines.forEach((l, i) => els.push(b(text(`Bu${i}`, l, "small", DIM, 2, 19 + i * 12))));
  return els;
}
