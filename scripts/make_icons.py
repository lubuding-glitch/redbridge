#!/usr/bin/env python3
"""Generate RedBridge icons (pure Python, no dependencies).

Draws a white bridge (arch + deck + pillars) on a red rounded square,
with 4x supersampling for anti-aliasing. Run from the repo root:

    python3 scripts/make_icons.py
"""
import math
import os
import struct
import zlib

RED = (255, 36, 66)
WHITE = (255, 255, 255)


def coverage(x, y):
    """Return (inside_bg, inside_fg) for a point in unit coordinates [0,1]."""
    # Rounded square background
    r = 0.22
    cx = min(max(x, r), 1 - r)
    cy = min(max(y, r), 1 - r)
    bg = (x - cx) ** 2 + (y - cy) ** 2 <= r * r

    fg = False
    # Arch: ring segment of a circle centred below the deck
    acx, acy, R, w = 0.5, 0.76, 0.42, 0.08
    d = math.hypot(x - acx, y - acy)
    if y <= 0.52 and R - w <= d <= R:
        fg = True
    # Deck
    if 0.12 <= x <= 0.88 and 0.50 <= y <= 0.575:
        fg = True
    # Pillars
    for px in (0.24, 0.76):
        if abs(x - px) <= 0.04 and 0.50 <= y <= 0.74:
            fg = True
    # Hangers from arch to deck
    for hx in (0.38, 0.5, 0.62):
        top = acy - math.sqrt(max(R * R - (hx - acx) ** 2, 0))
        if abs(x - hx) <= 0.016 and top <= y <= 0.52:
            fg = True
    # Water line
    if 0.16 <= x <= 0.84 and 0.79 <= y <= 0.83:
        fg = True
    return bg, fg


def render(size, ss=4):
    rows = []
    for py in range(size):
        row = bytearray([0])  # filter type 0
        for px in range(size):
            bg_n = fg_n = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = (px + (sx + 0.5) / ss) / size
                    y = (py + (sy + 0.5) / ss) / size
                    bg, fg = coverage(x, y)
                    bg_n += bg
                    fg_n += bg and fg
            n = ss * ss
            a = bg_n / n
            f = fg_n / max(bg_n, 1)
            col = [round(RED[i] * (1 - f) + WHITE[i] * f) for i in range(3)]
            row += bytes(col + [round(a * 255)])
        rows.append(bytes(row))
    return b"".join(rows)


def write_png(path, size):
    raw = render(size)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


if __name__ == "__main__":
    os.makedirs("icons", exist_ok=True)
    for s in (16, 32, 48, 128):
        write_png(f"icons/icon{s}.png", s)
    os.makedirs("docs", exist_ok=True)
    write_png("docs/logo.png", 256)
    print("icons written")
