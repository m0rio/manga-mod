#!/usr/bin/env python3
"""README の動く見本（docs/*.gif）を作り直す。

台本（scenes.js）の記録を hooks/draw.js に描かせ、Chrome でコマ送りに撮って GIF にまとめる。
見た目を変えたら、これを走らせて差し替える。

    python3 docs/demo/make.py            # 全部
    python3 docs/demo/make.py demo tree  # 名前を挙げた場面だけ

要るもの: Pillow（pip install pillow）と Google Chrome。Chrome の場所は環境変数 CHROME で変えられる。
"""

import functools
import http.server
import json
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
OUT = HERE.parent
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

# 撮る倍率。GitHub の README の幅で、細い線がつぶれない大きさにする。
SCALE = 1.5
# 1回に撮る一覧の大きさの上限（倍率をかける前）。
SHEET_W, SHEET_H = 2920, 1900
# 透明にする色の番号。
CLEAR = 255


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def chrome(profile: str, *args: str) -> str:
    done = subprocess.run(
        [CHROME, "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", f"--user-data-dir={profile}", "--virtual-time-budget=5000", *args],
        check=True,
        capture_output=True,
        text=True,
        timeout=180,
    )
    return done.stdout


def shoot(base: str, scene: dict, tmp: str) -> list[Image.Image]:
    """場面をコマ送りに撮る。1回に、縦横に並べた一覧を1枚撮って、切り分ける。"""
    cols = max(1, SHEET_W // scene["w"])
    rows = max(1, SHEET_H // scene["h"])
    per = cols * rows
    w, h = round(scene["w"] * SCALE), round(scene["h"] * SCALE)
    frames: list[Image.Image] = []

    for sheet in range(-(-scene["frames"] // per)):
        shot = Path(tmp) / f"{scene['name']}-{sheet}.png"
        chrome(
            f"{tmp}/chrome",
            f"--force-device-scale-factor={SCALE}",
            f"--window-size={scene['w'] * cols},{scene['h'] * rows}",
            f"--screenshot={shot}",
            f"{base}?scene={scene['name']}&sheet={sheet}&per={per}&h={scene['h']}",
        )
        page = Image.open(shot).convert("RGB")
        if page.size != (w * cols, h * rows):
            sys.exit(f"{scene['name']}: 撮った絵の大きさが違う: {page.size}")
        for i in range(min(per, scene["frames"] - sheet * per)):
            x, y = (i % cols) * w, (i // cols) * h
            frames.append(page.crop((x, y, x + w, y + h)))

    return frames


def save(frames: list[Image.Image], to: Path, fps: float) -> None:
    w, h = frames[0].size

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

    out[0].save(to, save_all=True, append_images=out[1:], duration=round(1000 / fps), loop=0, disposal=1, transparency=CLEAR, optimize=False)


def main() -> None:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(REPO)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/docs/demo/index.html"

    with tempfile.TemporaryDirectory() as tmp:
        found = re.search(r'<pre id="meta">(.*?)</pre>', chrome(f"{tmp}/chrome", "--dump-dom", f"{base}?meta"), re.S)
        if found is None:
            sys.exit("場面の一覧を読めない")
        scenes = json.loads(found.group(1).replace("&amp;", "&"))
        names = sys.argv[1:] or [scene["name"] for scene in scenes]
        unknown = set(names) - {scene["name"] for scene in scenes}
        if unknown:
            sys.exit(f"そんな場面は無い: {', '.join(sorted(unknown))}")

        for scene in scenes:
            if scene["name"] not in names:
                continue
            to = OUT / f"{scene['name']}.gif"
            frames = shoot(base, scene, tmp)
            save(frames, to, scene["fps"])
            print(f"{to.relative_to(REPO)}: {len(frames)} コマ、{frames[0].width}x{frames[0].height}、{to.stat().st_size / 1e6:.2f} MB", flush=True)

    server.shutdown()


if __name__ == "__main__":
    main()
