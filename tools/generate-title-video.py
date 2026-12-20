#!/usr/bin/env python3
"""Render a seamless 20-second 1280x720 30fps H.264 3D flyover video of the
Kingdom of David Winter Map using Playwright + Three.js + ffmpeg.

Intended to be executed with `python3` (pyenv, which has playwright + Pillow).
Calls `/usr/bin/python3 tools/build-kingdom-sculpt.py` automatically (numpy + Pillow).
"""

from __future__ import annotations

import argparse
import base64
import functools
import http.server
import io
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

SCRIPT_DIR = Path(__file__).resolve().parent
GAME_ROOT = SCRIPT_DIR.parent
TMP_DIR = Path("/tmp/dw-title-video")
OUT_DIR = GAME_ROOT / "assets" / "video"
SCRATCH_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "463b6fb5-2b99-4461-bd4d-1d078c92d1e0/scratch"
)

WIDTH = 1280
HEIGHT = 720
FPS = 24
NUM_SHOTS = 4
SHOT_FRAMES = 132   # 5.5s each at 24fps
FADE_FRAMES = 18    # 0.75s crossfade overlap -> 4*(132-18) = 456 frames = 19.0s exact loop
TOTAL_FRAMES = NUM_SHOTS * (SHOT_FRAMES - FADE_FRAMES)


class CustomHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0]
        if clean == "/_kingdom_hires.jpg":
            return str(TMP_DIR / "kingdom-hires.jpg")
        if clean == "/_kingdom_sculpt.png":
            return str(TMP_DIR / "kingdom-sculpt.png")
        return super().translate_path(path)

    def log_message(self, format: str, *args) -> None:
        return


def start_server() -> tuple[http.server.ThreadingHTTPServer, int]:
    handler = functools.partial(CustomHandler, directory=str(GAME_ROOT))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server, port


def capture_canvas_jpeg_bytes(page) -> bytes:
    data_url = page.evaluate(
        "() => document.getElementById('c').toDataURL('image/jpeg', 0.92)"
    )
    _, b64 = data_url.split(",", 1)
    return base64.b64decode(b64)


def capture_canvas_rgb(page) -> bytes:
    raw = capture_canvas_jpeg_bytes(page)
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    return im.tobytes()


def blend_rgb(a: bytes, b: bytes, alpha: float) -> bytes:
    ia = Image.frombytes("RGB", (WIDTH, HEIGHT), a)
    ib = Image.frombytes("RGB", (WIDTH, HEIGHT), b)
    return Image.blend(ia, ib, alpha).tobytes()


def smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def ensure_sculpt() -> None:
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    py_sys = "/usr/bin/python3" if os.path.exists("/usr/bin/python3") else sys.executable
    subprocess.run(
        [py_sys, str(SCRIPT_DIR / "build-kingdom-sculpt.py"), "--out-dir", str(TMP_DIR)],
        check=True,
    )


def render(preview_only: bool = False, crf: int = 23) -> None:
    ensure_sculpt()
    server, port = start_server()
    url = f"http://127.0.0.1:{port}/tools/title-video-renderer.html"
    print(f"[video] Serving renderer at {url}")

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
                "--disable-dev-shm-usage",
            ],
        )
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
        page.on(
            "console",
            lambda msg: errors.append(f"console.{msg.type}: {msg.text}")
            if msg.type == "error"
            else None,
        )
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_function(
            "() => window.__RENDERER_READY__ === true || Boolean(window.__RENDERER_ERROR__)",
            timeout=60000,
        )
        err = page.evaluate("() => window.__RENDERER_ERROR__ || null")
        if err:
            raise RuntimeError(f"Renderer init error: {err}")

        if preview_only:
            SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
            for s in range(NUM_SHOTS):
                for tag, prog, t_sec in [("a", 0.10, s * 5.0 + 0.5), ("b", 0.90, s * 5.0 + 4.5)]:
                    ok = page.evaluate(f"() => window.renderShotFrame({s}, {prog}, {t_sec})")
                    if not ok:
                        raise RuntimeError(f"renderShotFrame failed for shot {s} {tag}")
                    raw = capture_canvas_jpeg_bytes(page)
                    out_p = SCRATCH_DIR / f"flyover_preview_s{s}_{tag}.jpg"
                    out_p.write_bytes(raw)
                    print(f"[video] Saved preview {out_p} ({len(raw)//1024} KB)")
            browser.close()
            server.shutdown()
            if errors:
                print("[video] Console/page errors:", errors)
            return

        # Full seamless loop render (streaming directly to ffmpeg to stay low memory)
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        out_mp4 = OUT_DIR / "kingdom-flyover.mp4"
        poster_jpg = OUT_DIR / "kingdom-flyover-poster.jpg"

        ffmpeg_cmd = [
            "ffmpeg", "-y", "-loglevel", "warning",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS),
            "-i", "-",
            "-c:v", "libx264", "-profile:v", "high", "-level", "4.0",
            "-preset", "medium", "-crf", str(crf),
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
            str(out_mp4),
        ]
        print(f"[video] Starting ffmpeg encode -> {out_mp4} ({TOTAL_FRAMES} frames @ {FPS}fps)")
        proc = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE)
        assert proc.stdin is not None

        def render_frame(shot_idx: int, local_idx: int) -> bytes:
            prog = local_idx / float(SHOT_FRAMES - 1)
            t_sec = (shot_idx * (SHOT_FRAMES - FADE_FRAMES) + local_idx) / float(FPS)
            page.evaluate(f"() => window.renderShotFrame({shot_idx}, {prog:.6f}, {t_sec:.6f})")
            return capture_canvas_rgb(page)

        t0 = time.time()
        shot0_head: list[bytes] = []
        frame_count = 0

        for s in range(NUM_SHOTS):
            print(f"[video] Rendering shot {s}/{NUM_SHOTS - 1} ({SHOT_FRAMES} frames)...")
            if s == 0:
                for i in range(FADE_FRAMES):
                    shot0_head.append(render_frame(0, i))
                Image.frombytes("RGB", (WIDTH, HEIGHT), shot0_head[0]).save(
                    poster_jpg, "JPEG", quality=86, optimize=True
                )

            body_end = SHOT_FRAMES - FADE_FRAMES
            for i in range(FADE_FRAMES, body_end):
                rgb = render_frame(s, i)
                proc.stdin.write(rgb)
                frame_count += 1
                if frame_count % 40 == 0:
                    elapsed = time.time() - t0
                    eta = (elapsed / frame_count) * (TOTAL_FRAMES - frame_count)
                    print(f"[video]   emitted {frame_count}/{TOTAL_FRAMES} frames ({elapsed:.1f}s elapsed, ETA {eta:.0f}s)")

            nxt = (s + 1) % NUM_SHOTS
            for k in range(FADE_FRAMES):
                tail_rgb = render_frame(s, body_end + k)
                head_rgb = shot0_head[k] if nxt == 0 else render_frame(nxt, k)
                alpha = smoothstep((k + 1) / float(FADE_FRAMES + 1))
                proc.stdin.write(blend_rgb(tail_rgb, head_rgb, alpha))
                frame_count += 1
                if frame_count % 40 == 0:
                    elapsed = time.time() - t0
                    eta = (elapsed / frame_count) * (TOTAL_FRAMES - frame_count)
                    print(f"[video]   emitted {frame_count}/{TOTAL_FRAMES} frames ({elapsed:.1f}s elapsed, ETA {eta:.0f}s)")

        proc.stdin.close()
        ret = proc.wait()
        browser.close()
        server.shutdown()
        if ret != 0:
            raise RuntimeError(f"ffmpeg exited with code {ret}")
        if errors:
            print("[video] Warnings/errors during render:", errors)
        size_mb = out_mp4.stat().st_size / (1024 * 1024)
        print(f"[video] Done! {frame_count} frames -> {out_mp4} ({size_mb:.2f} MB), poster {poster_jpg}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview-only", action="store_true")
    parser.add_argument("--crf", type=int, default=22)
    args = parser.parse_args()
    render(preview_only=args.preview_only, crf=args.crf)


if __name__ == "__main__":
    main()
