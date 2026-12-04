/**
 * How wide text renders in the bar's bitmap fonts.
 *
 * The widths are a compact copy of busy-lib's font maps for printable ASCII. busy-lib's own `textWidth` needs each
 * font's map registered, about 9 KiB of the app's 128 KiB heap per font; these tables take a few hundred bytes.
 * tests/fonts.test.ts checks them against busy-lib.
 */

export type Font = "tiny" | "small" | "extra_large";

/** Advance widths for printable ASCII (32..126), encoded as chr(32 + advance). */
const ADVANCES: Record<Font, string> = {
  tiny: "#\"$&$%%\"##$$\"$\"%$$$$$$$$$$\"\"$$$$$$$$$$$$$$$%$&%%$%$$$%&&$&%#%#$$#$$$$$##$\"\"$\"&$$$$#$$$$&$$$$\"$%",
  small: "\"\"$&$%%\"##$$\"#\"#$#$$$$$$$$\"#$$$$%%%%%%%%%\"$%$&%%%%%%$%$&$$$###$$$$$$$$#$$\"#$\"&$$$$#$#$$&$$$$\"$%",
  extra_large: "$#&*)+*#%%''#$#&(%((((((((##%'%',((((''((%'(')(((((('())(('$&$(%%((((''((%'(')(((((('())(('&#&(",
};

/** Width in pixels, letter spacing included; a character outside printable ASCII counts as 4. */
export function textWidth(text: string, font: Font): number {
  const table = ADVANCES[font];
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    const index = text.charCodeAt(i) - 32;
    total += index >= 0 && index < table.length ? table.charCodeAt(index) - 32 : 4;
  }
  return total;
}
