#!/usr/bin/env python3
"""Build a high-resolution 3D sculpt map (R=elevation, G=water, B=lanterns)
and crisp texture copy from the Kingdom of David Winter Map.

Intended to be executed with /usr/bin/python3 (which has numpy + Pillow).
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
GAME_ROOT = SCRIPT_DIR.parent
DEFAULT_SRC = GAME_ROOT.parent / "david-winter" / "Kingdom of David Winter Map.jpg"
FALLBACK_SRC = GAME_ROOT / "assets" / "maps" / "kingdom.jpg"
FX_SRC = GAME_ROOT / "assets" / "maps" / "kingdom-fx.png"


def box_blur_2d(arr: np.ndarray, radius: int) -> np.ndarray:
    if radius <= 0:
        return arr.astype(np.float32)
    out = arr.astype(np.float32)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (radius, radius)
        padded = np.pad(out, pad, mode="edge")
        cs = np.cumsum(padded, axis=axis, dtype=np.float64)
        k = 2 * radius + 1
        if axis == 0:
            zero = np.zeros((1, out.shape[1]), dtype=np.float64)
            cs = np.vstack([zero, cs])
            out = ((cs[k:] - cs[:-k]) / k).astype(np.float32)
        else:
            zero = np.zeros((out.shape[0], 1), dtype=np.float64)
            cs = np.hstack([zero, cs])
            out = ((cs[:, k:] - cs[:, :-k]) / k).astype(np.float32)
    return out


def gauss_bump(xn: np.ndarray, yn: np.ndarray, cx: float, cy: float, sx: float, sy: float) -> np.ndarray:
    dx = (xn - cx) / max(1e-4, sx)
    dy = (yn - cy) / max(1e-4, sy)
    return np.exp(-0.5 * (dx * dx + dy * dy)).astype(np.float32)


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    diff = edge1 - edge0
    if abs(diff) < 1e-6:
        return (x >= edge1).astype(np.float32)
    t = np.clip((x - edge0) / diff, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def sobel_mag(arr: np.ndarray) -> np.ndarray:
    p = np.pad(arr.astype(np.float32), 1, mode="edge")
    gx = (
        -p[:-2, :-2] + p[:-2, 2:]
        - 2.0 * p[1:-1, :-2] + 2.0 * p[1:-1, 2:]
        - p[2:, :-2] + p[2:, 2:]
    )
    gy = (
        -p[:-2, :-2] - 2.0 * p[:-2, 1:-1] - p[:-2, 2:]
        + p[2:, :-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:]
    )
    return np.hypot(gx, gy).astype(np.float32)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, default=Path("/tmp/dw-title-video"))
    parser.add_argument("--sculpt-w", type=int, default=1024)
    parser.add_argument("--sculpt-h", type=int, default=768)
    args = parser.parse_args()

    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    src_path = DEFAULT_SRC if DEFAULT_SRC.exists() else FALLBACK_SRC
    if not src_path.exists():
        raise FileNotFoundError(f"Could not find Kingdom map at {DEFAULT_SRC} or {FALLBACK_SRC}")

    print(f"[sculpt] Loading source map: {src_path}")
    im_full = Image.open(src_path).convert("RGB")

    # Crisp 2048x1536 copy for Three.js terrain albedo
    hires_w, hires_h = 2048, 1536
    im_hires = im_full.resize((hires_w, hires_h), Image.Resampling.LANCZOS) if im_full.size != (hires_w, hires_h) else im_full
    hires_out = out_dir / "kingdom-hires.jpg"
    im_hires.save(hires_out, "JPEG", quality=92, optimize=True)

    # Working resolution for sculpted elevation, water, and warm lantern masks
    w, h = args.sculpt_w, args.sculpt_h
    im_s = im_full.resize((w, h), Image.Resampling.LANCZOS)
    rgb = np.asarray(im_s, dtype=np.float32)
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / float(w)
    yn = yy / float(h)

    # Load pre-computed FX mask as baseline signal when available
    if FX_SRC.exists():
        fx_im = Image.open(FX_SRC).convert("RGB").resize((w, h), Image.Resampling.BILINEAR)
        fx_arr = np.asarray(fx_im, dtype=np.float32) / 255.0
        fx_water = fx_arr[:, :, 1]
        fx_glow = fx_arr[:, :, 2]
    else:
        fx_water = np.zeros((h, w), dtype=np.float32)
        fx_glow = np.zeros((h, w), dtype=np.float32)

    # Detect cream parchment map label banners (bright, low saturation, neutral warm)
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = (max_c - min_c) / np.maximum(1.0, max_c)
    is_banner = (
        (r > 212) & (g > 202) & (b > 172) & (sat < 0.24)
        & (yn > 0.08)  # exclude northern snow caps
    ).astype(np.float32)
    # Suppress banners slightly in the snow region so mountains stay crisp
    is_banner *= smoothstep(0.14, 0.28, yn)
    is_banner = np.clip(box_blur_2d(is_banner, 2) * 1.4, 0.0, 1.0)

    # Title/compass (top-left) and scale bar (bottom-right) exclusion masks
    corner_mask = smoothstep(0.24, 0.18, xn) * smoothstep(0.29, 0.22, yn)
    scale_mask = smoothstep(0.79, 0.84, xn) * smoothstep(0.87, 0.92, yn)

    # Refined water mask: combine FX water + cool blue-teal river/lake/sea detection
    is_snow = (lum > 0.80) & (np.abs(r - b) < 28.0) & (yn < 0.30)
    blue_excess = b - r
    green_bal = g - r
    water_det = (
        (blue_excess > 11.0)
        & (b > 110.0)
        & (r < 194.0)
        & (green_bal > -7.0)
        & (is_snow < 0.5)
    ).astype(np.float32)
    water = np.maximum(fx_water, box_blur_2d(water_det, 2))
    # Catch the pale frozen pond in the northern snowy valley & Celebration lake
    pond_north = gauss_bump(xn, yn, 0.60, 0.14, 0.055, 0.032) * (blue_excess > 4.0) * (lum > 0.58)
    water = np.clip(np.maximum(water, pond_north * 0.9), 0.0, 1.0)
    water *= (1.0 - corner_mask) * (1.0 - scale_mask) * (1.0 - is_banner * 0.85)
    water = np.clip(box_blur_2d(smoothstep(0.28, 0.68, water), 1), 0.0, 1.0)

    # --- Sculpted 3D Elevation (R channel) ---
    # Macro north-to-south mountain slope
    macro_slope = np.power(np.clip(1.0 - yn, 0.0, 1.0), 1.45) * 0.44

    # Dramatic northern alpine mountain range modulated by snow/rock luminance contrast
    north_band = smoothstep(0.35, 0.05, yn)
    lum_m = box_blur_2d(lum, 6)
    ridge_detail = np.clip((lum_m - 0.32) * 1.15, 0.0, 1.0)
    alpine_peaks = north_band * (0.28 + 0.30 * ridge_detail)

    # Sculpted landmark landforms
    mystical_crag = 0.34 * gauss_bump(xn, yn, 0.495, 0.145, 0.055, 0.058)
    west_alps = 0.24 * gauss_bump(xn, yn, 0.30, 0.07, 0.12, 0.075)
    east_alps = 0.28 * gauss_bump(xn, yn, 0.80, 0.07, 0.14, 0.085)
    arthur_cliff = 0.26 * gauss_bump(xn, yn, 0.185, 0.345, 0.068, 0.065)
    haunted_hill = 0.17 * gauss_bump(xn, yn, 0.382, 0.285, 0.048, 0.052)
    walled_terrace = 0.14 * gauss_bump(xn, yn, 0.555, 0.565, 0.185, 0.145)
    aqueduct_ridge = 0.13 * gauss_bump(xn, yn, 0.452, 0.422, 0.055, 0.032)
    east_autumn_hills = 0.18 * gauss_bump(xn, yn, 0.77, 0.34, 0.18, 0.15)
    abbey_knoll = 0.10 * gauss_bump(xn, yn, 0.72, 0.26, 0.06, 0.05)
    churches_hill = 0.12 * gauss_bump(xn, yn, 0.835, 0.215, 0.055, 0.05)
    shires_hills = 0.11 * gauss_bump(xn, yn, 0.22, 0.59, 0.13, 0.13)
    west_country = 0.08 * gauss_bump(xn, yn, 0.34, 0.82, 0.10, 0.08)

    # Architectural & rocky micro-relief from softened local luminance contrast
    # Kept subtle so roofs & parchment banners remain crisp and painterly (not wrinkled)
    lum_soft = box_blur_2d(lum, 14)
    lum_mid = box_blur_2d(lum, 5)
    edges = sobel_mag(box_blur_2d(lum, 2))
    edges = np.clip(box_blur_2d(edges, 4) / 0.9, 0.0, 1.0)
    local_relief = (lum_mid - lum_soft) * 0.11 + edges * 0.025
    local_relief *= (1.0 - water) * (1.0 - is_banner * 0.96) * (1.0 - corner_mask)

    land_h = (
        0.14
        + macro_slope
        + alpine_peaks
        + mystical_crag
        + west_alps
        + east_alps
        + arthur_cliff
        + haunted_hill
        + walled_terrace
        + aqueduct_ridge
        + east_autumn_hills
        + abbey_knoll
        + churches_hill
        + shires_hills
        + west_country
        + local_relief
    )

    # Normalize land elevation cleanly into [0.10, 0.96] before carving water basins
    land_mask = (water < 0.35) & (corner_mask < 0.5) & (scale_mask < 0.5)
    lo = float(np.percentile(land_h[land_mask], 2))
    hi = float(np.percentile(land_h[land_mask], 99.4))
    land_norm = np.clip((land_h - lo) / max(1e-5, hi - lo), 0.0, 1.0)
    land_norm = 0.10 + land_norm * 0.86

    # Gentle relative river/lake carving so highland streams never dig potholes
    water_soft = box_blur_2d(water, 4)
    elev = land_norm - water_soft * 0.14

    # Organic sculptural smoothing (broad hills + gentle crisp peaks)
    elev_s1 = box_blur_2d(elev, 7)
    elev_s2 = box_blur_2d(elev, 3)
    elev = np.clip(elev_s1 * 0.62 + elev_s2 * 0.38, 0.0, 1.0)

    # Keep top-left & bottom-right corners calm
    elev = elev * (1.0 - corner_mask * 0.65) + 0.14 * (corner_mask * 0.65)

    # --- Crisp Pinpoint Window / Lantern Glow Mask (B channel) ---
    # Target ~1-3% of pixels so cottages sparkle warmly at dusk without glowing whole roofs/trees
    warmth = (r - b) / 255.0
    local_mean = box_blur_2d(lum * 255.0, 4)
    lum255 = lum * 255.0
    bright_lamp = (
        np.clip((lum255 - local_mean - 30.0) / 42.0, 0.0, 1.0)
        * np.clip((warmth - 0.16) / 0.28, 0.0, 1.0)
        * np.clip((sat - 0.22) / 0.35, 0.0, 1.0)
    )
    pinpoint_fx = np.clip((fx_glow - 0.38) / 0.55, 0.0, 1.0)
    glow_raw = np.clip(pinpoint_fx * 0.85 + bright_lamp * 1.45, 0.0, 1.0)
    glow_raw = np.power(glow_raw, 1.65)

    # Boost key village settlements while keeping forests/fields dark at dusk
    pop_boost = (
        0.18
        + 0.95 * gauss_bump(xn, yn, 0.55, 0.55, 0.17, 0.13)
        + 0.90 * gauss_bump(xn, yn, 0.68, 0.12, 0.07, 0.05)
        + 0.95 * gauss_bump(xn, yn, 0.76, 0.72, 0.16, 0.14)
        + 0.70 * gauss_bump(xn, yn, 0.495, 0.15, 0.05, 0.05)
        + 0.65 * gauss_bump(xn, yn, 0.185, 0.34, 0.05, 0.05)
    )
    glow = np.clip(glow_raw * pop_boost, 0.0, 1.0)
    glow *= (1.0 - water) * (1.0 - corner_mask) * (1.0 - scale_mask) * (1.0 - is_banner * 0.98)
    glow = np.clip(glow * 1.15, 0.0, 1.0)

    sculpt = np.stack([elev, water, glow], axis=-1)
    sculpt_u8 = np.clip(np.round(sculpt * 255.0), 0, 255).astype(np.uint8)
    sculpt_out = out_dir / "kingdom-sculpt.png"
    Image.fromarray(sculpt_u8, mode="RGB").save(sculpt_out, "PNG", optimize=True)

    print(
        f"[sculpt] Saved {hires_out} ({hires_w}x{hires_h}) & {sculpt_out} ({w}x{h}) "
        f"| water={float(water.mean()):.3f} glow={float(glow.mean()):.3f} elev=[{float(elev.min()):.2f},{float(elev.max()):.2f}]"
    )


if __name__ == "__main__":
    main()
