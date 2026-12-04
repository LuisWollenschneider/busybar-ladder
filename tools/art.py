#!/usr/bin/env python3
"""Makes Ladder's pictures: backgrounds, animations, sprites and the app's icons.

  src/images/ladder.png          the ranking's background, 72x16: a dark navy wash
  src/images/vs*.png             the match screen: blue left side, red right side, a bright slash between them;
                                 vs_left / vs_right light up the winner's side and dim the other, vs_draw both
  src/animations/glint           a glint sweeping across the leader's gold medal (loops, transparent)
  src/animations/win             a match won: a green glossy badge with a light sweep (one-shot)
  src/animations/draw            a draw: a slate-blue badge with a light sweep (one-shot)
  src/animations/leader          a new leader: confetti over a gold-rimmed night badge (loops)
  src/appmeta/icon_*.png         the app's icons: a podium (front 8x8 color, back 11x11 gray)
  src/sprites.ts                 XPM sprites: the medals and the crown

The .anim container is the firmware's "bicycle1"; the encoder is Rally's (tools/art.py of busybar-rally).

    python3 tools/art.py                   # write everything
    python3 tools/art.py --preview out     # also out-<name>.png, enlarged
"""

import math
import random
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANIM = ROOT / "src" / "animations"
IMAGES = ROOT / "src" / "images"
SPRITES = ROOT / "src" / "sprites.ts"
APPMETA = ROOT / "src" / "appmeta"

W, H = 72, 16
RGBA = tuple[int, int, int, int]
Frame = list[list[RGBA]]
CLEAR: RGBA = (0, 0, 0, 0)
BLACK: RGBA = (0, 0, 0, 255)


def rgb(value: str, a: int = 255) -> RGBA:
    return (int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16), a)


def mix(a: RGBA, b: RGBA, f: float) -> RGBA:
    f = max(0.0, min(1.0, f))
    return tuple(round(x + (y - x) * f) for x, y in zip(a, b))  # type: ignore[return-value]


def blank(w: int, h: int, fill: RGBA = CLEAR) -> Frame:
    return [[fill] * w for _ in range(h)]


def put(f: Frame, x: int, y: int, c: RGBA) -> None:
    if 0 <= y < len(f) and 0 <= x < len(f[0]):
        f[y][x] = c


def over(f: Frame, x: int, y: int, c: RGBA) -> None:
    """Blends `c` over the pixel by its alpha."""
    if 0 <= y < len(f) and 0 <= x < len(f[0]):
        base = f[y][x]
        a = c[3] / 255
        f[y][x] = (round(base[0] + (c[0] - base[0]) * a), round(base[1] + (c[1] - base[1]) * a),
                   round(base[2] + (c[2] - base[2]) * a), max(base[3], c[3]))


# ---- containers

HEADER = "<8sBBBBHHBBIIII"
SECTION = "<III"
FRAME = "<BHH"
MASK_FULLY_WHITE = 1
PIXELS_RAW, PIXELS_RLE = 0, 1
BGR888, BGRA8888 = 0, 2


def rle(data: bytes, block: int) -> bytes:
    """Runs of 3+ equal blocks as (count, block), everything else as (0x80 | count, blocks...); counts up to 127."""
    blocks = [data[i:i + block] for i in range(0, len(data), block)]
    out = bytearray()
    i = 0
    while i < len(blocks):
        run = 1
        while i + run < len(blocks) and run < 127 and blocks[i + run] == blocks[i]:
            run += 1
        if run >= 3:
            out.append(run)
            out += blocks[i]
            i += run
            continue
        start = i
        while i < len(blocks) and i - start < 127:
            ahead = 1
            while i + ahead < len(blocks) and ahead < 3 and blocks[i + ahead] == blocks[i]:
                ahead += 1
            if ahead >= 3:
                break
            i += 1
        out.append(0x80 | (i - start))
        for b in blocks[start:i]:
            out += b
    return bytes(out)


def encode(frames: list[Frame], fps: int, alpha: bool) -> bytes:
    w, h = len(frames[0][0]), len(frames[0])
    block = 4 if alpha else 3
    encoded = []
    for frame in frames:
        if alpha:
            raw = bytes(v for row in frame for (r, g, b, a) in row for v in (b, g, r, a))
        else:
            raw = bytes(v for row in frame for (r, g, b, _a) in row for v in (b, g, r))
        packed = rle(raw, block)
        encoded.append((PIXELS_RLE, packed) if len(packed) < len(raw) else (PIXELS_RAW, raw))
    name = b"default\0"
    sections_len = struct.calcsize(SECTION) + len(name)
    frames_len = sum(struct.calcsize(FRAME) + len(d) for _, d in encoded)
    max_len = max(len(d) for _, d in encoded)
    header = struct.pack(HEADER, b"bicycle1", 0, w, h, BGRA8888 if alpha else BGR888, 0, max_len, fps, 0,
                         sections_len, frames_len, 1, len(encoded))
    out = bytearray(header)
    out += struct.pack(SECTION, 0, len(frames) - 1, len(header) + sections_len) + name
    for enc, data in encoded:
        out += struct.pack(FRAME, enc | (MASK_FULLY_WHITE << 4), 0, len(data)) + data
    return bytes(out)


def png_bytes(frames: list[Frame], scale: int = 1, gap: int = 0, gray: bool = False) -> bytes:
    """RGBA PNG (gray: gray and alpha, from red); several frames one under another, enlarged, for previews."""
    width = len(frames[0][0]) * scale
    rows = []
    for frame in frames:
        for row in frame:
            pixels = [(px[0], px[3]) if gray else px for px in row]
            line = bytes(v for px in pixels for _ in range(scale) for v in px)
            rows += [line] * scale
        rows += [bytes((60, 0, 60, 255)) * width] * gap
    raw = b"".join(b"\0" + row for row in rows)

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, len(rows), 8, 4 if gray else 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def on_black(frames: list[Frame]) -> list[Frame]:
    """For previews: transparent pixels shown over black."""
    return [[[mix((0, 0, 0, 255), (r, g, b, 255), a / 255) for (r, g, b, a) in row] for row in f] for f in frames]


# ---- badges: the full front display, rounded, glossy, as the bar's own status themes

def badge(top: str, bottom: str, edge: str, high: str, level: float = 1.0) -> Frame:
    t, b, e, hi = rgb(top), rgb(bottom), rgb(edge), rgb(high)
    f = blank(W, H, (0, 0, 0, 255))
    for y in range(H):
        for x in range(W):
            cx, cy = min(x, W - 1 - x), min(y, H - 1 - y)
            if cx + cy < 2:
                continue
            if cx == 0 or cy == 0 or (cx == 1 and cy == 1):
                f[y][x] = mix((0, 0, 0, 255), e, level)
            elif y == 1:
                f[y][x] = mix((0, 0, 0, 255), hi, level * 0.8)
            else:
                f[y][x] = mix((0, 0, 0, 255), mix(t, b, (y - 2) / (H - 4)), level)
    return f


def sweep(f: Frame, centre: float, strength: float = 0.45) -> Frame:
    """A diagonal band of light across the badge."""
    g = [row[:] for row in f]
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            d = abs((x - centre) + (y - H / 2) * 0.6)
            k = max(0.0, 1 - d / 4) * strength
            if k > 0 and g[y][x] != (0, 0, 0, 255):
                g[y][x] = mix(g[y][x], (255, 255, 255, 255), k)
    return g




GREEN = ("#1FA85A", "#0A4A24", "#04230F", "#8CF0B4")
SLATE = ("#3A5A9A", "#14203E", "#080C1A", "#A0B8F0")
NIGHT = ("#3A2A08", "#120C02", "#C08A10", "#FFE08A")


def flash_badge(colours: tuple[str, str, str, str]) -> list[Frame]:
    frames = [badge(*colours, level=(i + 1) / 3) for i in range(3)]
    base = badge(*colours)
    frames += [sweep(base, -8 + i * 7) for i in range(14)]
    frames.append(base)
    return frames


def leader_frames() -> list[Frame]:
    rnd = random.Random(11)
    colours = [rgb(c) for c in ("#FF4A3A", "#FFD23A", "#2FD46B", "#3AA8FF", "#FF7AD9", "#FFFFFF")]
    pieces = [(rnd.uniform(0, W), rnd.uniform(0, H), rnd.choice(colours), rnd.uniform(0.6, 1.2), rnd.uniform(0, 6.28))
              for _ in range(28)]
    base = badge(*NIGHT)
    frames = []
    n = 24
    for i in range(n):
        f = [row[:] for row in base]
        for x0, y0, c, speed, ph in pieces:
            # Every piece falls a whole number of screens per loop, swaying, so the loop has no seam.
            y = (y0 + i * H * round(speed * 2) / n) % H
            x = x0 + 1.5 * math.sin(ph + i * 2 * math.pi / n)
            px, py = 2 + int(x) % (W - 4), 2 + int(y) % (H - 4)
            put(f, px, py, mix(c, BLACK, 0.2))
        frames.append(f)
    return frames


# ---- backgrounds

def ladder_bg() -> Frame:
    """Navy at the medal's column fading to black on the right, a touch lighter at the top."""
    f = blank(W, H, BLACK)
    for y in range(H):
        for x in range(W):
            k = max(0.0, 1 - x / 60) * 0.9 + 0.1
            k *= 1 - y / (H * 2.2)
            f[y][x] = mix(BLACK, rgb("#14204A"), k)
    return f


def slash_x(y: float) -> float:
    """The divider's x at row y: leaning right at the top, like a stroke from bottom left to top right."""
    return 39 - y * 6 / 15


BLUE = ("#1B3A8A", "#060E2A")
RED = ("#8A1B2A", "#2A060C")


def vs_bg(lit: str) -> Frame:
    """lit: "" both sides as they are, "left" / "right" the winner's side bright and the other grey, "draw" both a bit
    brighter with a golden slash."""
    f = blank(W, H, BLACK)
    for y in range(H):
        sx = slash_x(y)
        for x in range(W):
            left = x < sx
            top, bottom = BLUE if left else RED
            # Brighter towards the slash, darker at the outer edges and the bottom.
            near = 1 - min(1.0, abs(x - sx) / 36)
            c = mix(rgb(bottom), rgb(top), 0.35 + 0.65 * near * (1 - y / 22))
            if lit in ("left", "right"):
                won = (lit == "left") == left
                if won:
                    c = mix(c, (255, 255, 255, 255), 0.12)
                else:
                    g = round(0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2])
                    c = mix((g, g, g, 255), BLACK, 0.45)
            elif lit == "draw":
                c = mix(c, (255, 255, 255, 255), 0.06)
            d = x - sx
            if -1.5 < d < 1.5:
                # The slash: a bright core with soft edges, dark gaps either side.
                core = max(0.0, 1 - abs(d) / 0.9)
                line = rgb("#FFD24A") if lit == "draw" else rgb("#FFFFFF")
                c = mix(mix(c, BLACK, 0.6), line, core * 0.85)
            f[y][x] = c
    return f


# ---- sprites (XPM)

MEDAL_ROWS = [
    ".aaa....bbb.",
    "..aaa..bbb..",
    "...aaabbb...",
    "....aabb....",
    "...oooooo...",
    "..oyyyyyyo..",
    ".oywwyyyyyo.",
    ".oywyyyyyyo.",
    ".oyyyyyyyyo.",
    ".oyyyyyyyyo.",
    ".oyyyyyyyyo.",
    ".oyyyyyyyyo.",
    "..oyyyyyyo..",
    "...oooooo...",
]
PLAIN_ROWS = ["." * 12] * 4 + MEDAL_ROWS[4:]

MEDALS = {
    "gold": (MEDAL_ROWS, {"a": "#E0303A", "b": "#2A6AE0", "o": "#A06A08", "y": "#FFC21A", "w": "#FFF2B0"}),
    "silver": (MEDAL_ROWS, {"a": "#2A6AE0", "b": "#E0E4EC", "o": "#5A6470", "y": "#C4CCD8", "w": "#FFFFFF"}),
    "bronze": (MEDAL_ROWS, {"a": "#2FA05A", "b": "#E0E4EC", "o": "#6A3810", "y": "#CD7F3C", "w": "#FFC89A"}),
    "plain": (PLAIN_ROWS, {"o": "#24304E", "y": "#16203A", "w": "#2C3A60"}),
}

CROWN = ([
    "y..y..y",
    "yy.y.yy",
    "yyyyyyy",
    "yrywyry",
    "yyyyyyy",
], {"y": "#FFC21A", "r": "#E0303A", "w": "#FFF2B0"})


def glint_frames() -> list[Frame]:
    """A diagonal glint crossing the gold medal's disk, then a pause; the disk's pixels only."""
    disk = [(x, y) for y, row in enumerate(MEDAL_ROWS) for x, ch in enumerate(row) if ch in "yw" and y >= 4]
    frames = []
    for i in range(24):
        f = blank(12, 14)
        centre = -4 + i * 1.4
        if i < 12:
            for x, y in disk:
                d = abs((x - centre) + (y - 9) * 0.7)
                a = max(0.0, 1 - d / 1.6)
                if a > 0.05:
                    f[y][x] = (255, 250, 220, round(220 * a))
        frames.append(f)
    return frames


def xpm(rows: list[str], pal: dict[str, str]) -> str:
    keys = sorted(pal)
    lines = ["! XPM2", f"{len(rows[0])} {len(rows)} {len(keys) + 1} 1", ". c none"]
    lines += [f"{k} c {pal[k]}" for k in keys]
    lines += rows
    return "\n".join(lines) + "\n"


def grid_frames(rows: list[str], pal: dict[str, str]) -> list[Frame]:
    f = blank(len(rows[0]), len(rows))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in pal:
                put(f, x, y, rgb(pal[ch]))
    return [f]


def sprites_ts() -> str:
    out = [
        "// Made by tools/art.py; do not edit.",
        "/** Rank medals, 12x14 (the disk's centre at 5.5, 9): gold, silver, bronze and a plain disk for the rest. */",
        "export const MEDALS = {",
    ]
    for name, (rows, pal) in MEDALS.items():
        out.append(f"  {name}: {xpm(rows, pal)!r},".replace("'", '"'))
    out.append("};")
    out.append("/** The winner's crown, 7x5. */")
    out.append(f"export const CROWN = {xpm(*CROWN)!r};".replace("'", '"'))
    return "\n".join(out) + "\n"


# ---- the app's icons: a podium; the front one in color, the back one in gray

ICON_FRONT = ([
    "...yy...",
    "..y..y..",
    "...yy...",
    "..gggg..",
    "ssgggg..",
    "ssggggbb",
    "ssggggbb",
    "ssggggbb",
], {"y": "#FFE08A", "g": "#FFC21A", "s": "#C4CCD8", "b": "#CD7F3C"})

ICON_BACK = ([
    "....###....",
    "...#...#...",
    "....###....",
    "...........",
    "...#####...",
    "...#####...",
    "##.#####...",
    "##.#####.##",
    "##.#####.##",
    "##.#####.##",
    "##.#####.##",
], {"#": "#FFFFFF"})


# ---- everything

def main() -> None:
    preview = None
    if "--preview" in sys.argv:
        preview = Path(sys.argv[sys.argv.index("--preview") + 1])
    ANIM.mkdir(parents=True, exist_ok=True)
    IMAGES.mkdir(parents=True, exist_ok=True)

    images = {"ladder": ladder_bg(), "vs": vs_bg(""), "vs_left": vs_bg("left"), "vs_right": vs_bg("right"),
              "vs_draw": vs_bg("draw")}
    for name, f in images.items():
        (IMAGES / f"{name}.png").write_bytes(png_bytes([f]))
        if preview:
            Path(f"{preview}-{name}.png").write_bytes(png_bytes([f], 8))

    animations = [
        ("glint", glint_frames(), 12, True),
        ("win", flash_badge(GREEN), 16, False),
        ("draw", flash_badge(SLATE), 16, False),
        ("leader", leader_frames(), 10, False),
    ]
    for name, frames, fps, alpha in animations:
        data = encode(frames, fps, alpha)
        (ANIM / f"{name}.anim").write_bytes(data)
        print(f"{name}.anim  {len(frames)} frames  {len(data)} bytes")
        if preview:
            Path(f"{preview}-{name}.png").write_bytes(png_bytes(on_black(frames) if alpha else frames, 8, 2))

    if preview:
        for name, (rows, pal) in {**MEDALS, "crown": CROWN}.items():
            Path(f"{preview}-sprite_{name}.png").write_bytes(png_bytes(on_black(grid_frames(rows, pal)), 10))
    SPRITES.write_text(sprites_ts())

    (APPMETA / "icon_front_8x8.png").write_bytes(png_bytes(grid_frames(*ICON_FRONT)))
    (APPMETA / "icon_back_11x11.png").write_bytes(png_bytes(grid_frames(*ICON_BACK), gray=True))
    if preview:
        Path(f"{preview}-app_front.png").write_bytes(png_bytes(on_black(grid_frames(*ICON_FRONT)), 16))
        Path(f"{preview}-app_back.png").write_bytes(png_bytes(on_black(grid_frames(*ICON_BACK)), 12))


if __name__ == "__main__":
    main()
