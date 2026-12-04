/**
 * Text in the bar's extra_large glyphs with an outline round it, like the lettering of the BUSY Bar's status themes:
 * one XPM bitmap per character.
 *
 * The bar's JavaScript is slow per operation: rendering a whole string pixel by pixel took over 100 ms, enough for a
 * fast wheel spin to starve the display. Each character is rendered once and reused.
 */

import { textWidth } from "./fonts.ts";
import { GLYPHS } from "./glyphs.ts";

/** Glyph rows used: capitals and digits fill rows 2-11 of the 16. */
const FIRST_ROW = 2;
const CAP_ROWS = 10;

/** One character's bitmap, `dx` pixels right of the text's left edge. */
type Piece = { dx: number; data: string };
type PixelText = { width: number; pieces: Piece[] };

/** One character: its advance, its ink's width, and its rows' ink as bitmasks (bit x: column x). */
type Glyph = { advance: number; inkWidth: number; rows: number[] };
const glyphs = new Map<string, Glyph>();

function glyph(ch: string): Glyph {
  const cached = glyphs.get(ch);
  if (cached) return cached;
  const hex = GLYPHS[ch] ?? GLYPHS[" "];
  const advance = textWidth(ch, "extra_large");
  const within = (1 << advance) - 1;
  const rows: number[] = [];
  let all = 0;
  for (let r = 0; r < CAP_ROWS; r += 1) {
    const mask = parseInt(hex.slice((FIRST_ROW + r) * 4, (FIRST_ROW + r) * 4 + 4), 16) & within;
    rows.push(mask);
    all |= mask;
  }
  let inkWidth = 0;
  while (all >> inkWidth) inkWidth += 1;
  const g = { advance, inkWidth, rows };
  glyphs.set(ch, g);
  return g;
}

/** Rendered characters by character and colours; cleared when full. */
const rendered = new Map<string, string>();
const MAX_RENDERED = 16;

/** One character as XPM2 source: its ink plus the outline round it, transparent around. */
function render(g: Glyph, fill: string, outline: string): string {
  // One pixel of padding keeps the outline inside the bitmap.
  const w = g.inkWidth + 2;
  const h = CAP_ROWS + 2;
  // Whole rows as bitmasks, not pixel by pixel: the bar's JavaScript took about 40 ms per character that way.
  const ink = (y: number): number => (y >= 1 && y <= CAP_ROWS ? g.rows[y - 1] << 1 : 0);
  const lines = ["! XPM2", `${w} ${h} 3 1`, ". c none", `# c ${fill}`, `o c ${outline}`];
  for (let y = 0; y < h; y += 1) {
    const here = ink(y);
    // The 8 neighbours of every letter pixel: as thick at the corners as on the sides.
    const near = ink(y - 1) | here | ink(y + 1);
    const edge = (near | (near << 1) | (near >> 1)) & ~here;
    const chars: string[] = [];
    for (let x = 0; x < w; x += 1) chars.push((here >> x) & 1 ? "#" : (edge >> x) & 1 ? "o" : ".");
    lines.push(chars.join(""));
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * `text` in `fill` ("#RRGGBB") outlined in `outline`: a bitmap per inked character, and the width of the whole. The
 * letters' spacing keeps one outline off the next letter's ink.
 */
export function pixelText(text: string, fill: string, outline: string): PixelText {
  const pieces: Piece[] = [];
  let x0 = 0;
  let inkWidth = 0;
  for (const ch of text) {
    const g = glyph(ch);
    if (g.inkWidth > 0) {
      const key = `${ch}|${fill}|${outline}`;
      let data = rendered.get(key);
      if (data === undefined) {
        if (rendered.size >= MAX_RENDERED) rendered.clear();
        data = render(g, fill, outline);
        rendered.set(key, data);
      }
      pieces.push({ dx: x0, data });
      inkWidth = x0 + g.inkWidth;
    }
    x0 += g.advance;
  }
  return { width: inkWidth + 2, pieces };
}
