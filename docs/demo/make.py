#!/usr/bin/env python3
"""README の動く見本（docs/demo.gif）を作り直す。

台本（scene.js）の記録を hooks/draw.js に描かせ、Chrome でコマ送りに撮って GIF にまとめる。
見た目を変えたら、これを走らせて差し替える。

    python3 docs/demo/make.py

要るもの: Pillow（pip install pillow）と Google Chrome。Chrome の場所は環境変数 CHROME で変えられる。
"""

import functools
import http.server
import os
import re
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from PIL import Image, ImageChops

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
OUT = HERE.parent / "demo.gif"
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

# index.html と合わせる。
FRAME_W, FRAME_H = 16 * 3 + 340 * 2, 520
COLS, ROWS = 4, 3
PER = COLS * ROWS
# 撮る倍率。GitHub の README の幅で、細い線がつぶれない大きさにする。
SCALE = 1.5
# 透明にする色の番号。
CLEAR = 255


def scene(name: str) -> float:
    found = re.search(rf"^export const {name} = ([\d.]+)", (HERE / "scene.js").read_text(), re.M)
    if found is None:
        sys.exit(f"scene.js に {name} が無い")
    return float(found.group(1))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def shoot(url: str, to: Path, profile: str) -> None:
    subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--hide-scrollbars",
            "--no-first-run",
            "--no-default-browser-check",
            f"--user-data-dir={profile}",
            f"--force-device-scale-factor={SCALE}",
            f"--window-size={FRAME_W * COLS},{FRAME_H * ROWS}",
            "--virtual-time-budget=5000",
            f"--screenshot={to}",
            url,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=120,
    )


def main() -> None:
    fps = scene("FPS")
    total = round(scene("DURATION") * fps)
    w, h = round(FRAME_W * SCALE), round(FRAME_H * SCALE)
    frames: list[Image.Image] = []

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(REPO)))
    threading.Thread(target=server.serve_forever, daemon=True).start()

    with tempfile.TemporaryDirectory() as tmp:
        for sheet in range(-(-total // PER)):
            shot = Path(tmp) / f"sheet-{sheet}.png"
            shoot(f"http://127.0.0.1:{server.server_port}/docs/demo/index.html?sheet={sheet}&per={PER}", shot, f"{tmp}/chrome")
            page = Image.open(shot).convert("RGB")
            if page.size != (w * COLS, h * ROWS):
                sys.exit(f"撮った絵の大きさが違う: {page.size}")
            for i in range(min(PER, total - sheet * PER)):
                x, y = (i % COLS) * w, (i // COLS) * h
                frames.append(page.crop((x, y, x + w, y + h)))
            print(f"撮った: {len(frames)}/{total}", flush=True)
    server.shutdown()

    # 色は全コマで1つのパレットにそろえる。コマごとに変えると、動かない所がちらつく。
    picks = frames[:: max(1, len(frames) // 16)]
    board = Image.new("RGB", (w, h * len(picks)))
    for i, frame in enumerate(picks):
        board.paste(frame, (0, h * i))
    palette = board.quantize(colors=CLEAR, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    flat = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]

    # 前のコマと同じ点は透明にして、変わった所だけを持つ。
    out = [flat[0]]
    for before, now in zip(flat, flat[1:]):
        same = ImageChops.difference(before.convert("RGB"), now.convert("RGB")).convert("L").point(lambda v: 255 if v == 0 else 0)
        step = now.copy()
        step.paste(CLEAR, mask=same)
        out.append(step)

    out[0].save(
        OUT,
        save_all=True,
        append_images=out[1:],
        duration=round(1000 / fps),
        loop=0,
        disposal=1,
        transparency=CLEAR,
        optimize=False,
    )
    print(f"{OUT.relative_to(REPO)}: {len(out)} コマ、{w}x{h}、{OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
