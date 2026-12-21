#!/usr/bin/env python3
"""
Sync David Winter Knowledge Base (DWKB) into david-winter-game static assets.
Run with: /usr/bin/python3 tools/sync-dwkb.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import shutil
import sys
import urllib.parse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

DEFAULT_DWKB = Path("/home/antigravity/joelalejandro/david-winter")
GAME_ROOT = Path(__file__).resolve().parent.parent

ASSETS_MAPS = GAME_ROOT / "assets" / "maps"
ASSETS_COTTAGES = GAME_ROOT / "assets" / "cottages"
ASSETS_SKETCHES = GAME_ROOT / "assets" / "sketches"
DATA_DIR = GAME_ROOT / "data"

COLLECTION_BIOMES = {
    "the-christmas-collection": "winter",
    "the-christmas-ornaments-collection": "winter",
    "the-winterville-collection": "winter",
    "the-winter-chronicles-collection": "winter",
    "the-mystical-castles-of-britain-collection": "castle",
    "the-castle-collection": "castle",
    "the-king-arthur-collection": "castle",
    "the-haunted-house-collection": "castle",
    "the-churches-and-chapels-of-britain-collection": "churchyard",
    "the-celebration-cottages-collection": "meadow",
    "the-british-traditions-collection": "meadow",
    "the-garden-cottages-of-england-collection": "meadow",
    "the-shires": "meadow",
    "the-heart-of-england-series": "meadow",
    "the-southdowns-collection": "meadow",
    "the-west-country-collection": "meadow",
    "the-midlands-collection": "meadow",
    "the-collectors-guild-collection": "walled-city",
    "the-main-collection": "walled-city",
    "miscellaneous-david-winter-items": "walled-city",
    "the-porridge-pot-alley-collection": "walled-city",
    "the-pubs-and-taverns-of-england-collection": "walled-city",
    "the-eccentrics-collection": "walled-city",
    "the-dinner-party-collection": "walled-city",
    "the-victorian-rhyme-collection": "walled-city",
    "the-english-village-collection": "walled-city",
    "the-tiny-series": "walled-city",
    "the-traditional-crafts-collection": "walled-city",
    "special-events-and-promotional-pieces": "fairground",
    "special-limited-edition-and-charity-pieces": "estate",
    "the-seaside-boardwalk-collection": "coastal",
    "the-grand-tour-collection": "coastal",
    "the-scottish-collection": "highland",
    "the-irish-collection": "highland",
    "the-welsh-collection": "highland",
    "the-sherwood-forest-collection": "forest",
    "the-forest-of-dean-collection": "forest",
    "the-pilgrims-way-collection": "forest",
    "the-crack-the-code-collection": "forest",
    "the-david-winter-cameos": "walled-city",
    "the-david-winter-plate-collection": "fairground",
    "the-david-winter-scenes": "meadow",
}

SHORT_LABELS = {
    "Miscellaneous David Winter Items": "Miscellaneous Items",
    "Special Events and Promotional Pieces": "Special Events & Promo",
    "Special Limited Edition and Charity Pieces": "Special Ltd. Ed. & Charity",
    "The British Traditions Collection": "British Traditions",
    "The Castle Collection": "Castle Collection",
    "The Celebration Cottages Collection": "Celebration Cottages",
    "The Christmas Collection": "Christmas Collection",
    "The Christmas Ornaments Collection": "Christmas Ornaments",
    "The Churches and Chapels of Britain Collection": "Churches & Chapels",
    "The Collectors Guild Collection": "Collectors Guild",
    "The Crack The Code Collection": "Crack The Code",
    "The David Winter Cameos": "David Winter Cameos",
    "The David Winter Plate Collection": "Plate Collection",
    "The David Winter Scenes": "David Winter Scenes",
    "The Dinner Party Collection": "Dinner Party",
    "The Eccentrics Collection": "The Eccentrics",
    "The English Village Collection": "English Village",
    "The Forest of Dean Collection": "Forest of Dean",
    "The Garden Cottages of England Collection": "Garden Cottages",
    "The Grand Tour Collection": "The Grand Tour",
    "The Haunted House Collection": "Haunted House",
    "The Heart of England Series": "Heart of England",
    "The Irish Collection": "Irish Collection",
    "The King Arthur Collection": "King Arthur",
    "The Main Collection": "The Main Collection",
    "The Midlands Collection": "The Midlands",
    "The Mystical Castles of Britain Collection": "Mystical Castles",
    "The Pilgrims Way Collection": "Pilgrims Way",
    "The Porridge Pot Alley Collection": "Porridge Pot Alley",
    "The Pubs and Taverns of England Collection": "Pubs & Taverns",
    "The Scottish Collection": "Scottish Collection",
    "The Seaside Boardwalk Collection": "Seaside Boardwalk",
    "The Sherwood Forest Collection": "Sherwood Forest",
    "The Shires": "The Shires",
    "The Southdowns Collection": "The Southdowns",
    "The Tiny Series": "The Tiny Series",
    "The Traditional Crafts Collection": "Traditional Crafts",
    "The Victorian Rhyme Collection": "Victorian Rhyme",
    "The Welsh Collection": "Welsh Collection",
    "The West Country Collection": "West Country",
    "The Winter Chronicles Collection": "Winter Chronicles",
    "The Winterville Collection": "Winterville",
}


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = s.replace("&", "and").replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s or "item"


def unquote_md_path(path: str) -> str:
    return urllib.parse.unquote(path.strip())


def clean_md_value(val: str) -> str:
    val = val.strip()
    # Replace markdown links [text](url) -> text
    val = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", val)
    # Strip backticks
    val = val.replace("`", "")
    return val.strip()


def extract_link_url(val: str) -> str | None:
    m = re.search(r"\[[^\]]+\]\((https?://[^)]+)\)", val)
    return m.group(1).strip() if m else None


def box_blur_2d(arr: np.ndarray, radius: int) -> np.ndarray:
    """Fast separable box blur using numpy cumsum."""
    if radius <= 0:
        return arr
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


def optimize_map_and_fx(src_path: Path, slug: str, biome: str = "kingdom") -> tuple[str, str, int, int]:
    ASSETS_MAPS.mkdir(parents=True, exist_ok=True)
    im = Image.open(src_path).convert("RGB")
    max_w = 3072 if im.width >= 3000 else 2048
    if im.width > max_w:
        new_h = int(round(im.height * max_w / im.width))
        im_opt = im.resize((max_w, new_h), Image.Resampling.LANCZOS)
    else:
        im_opt = im
    map_rel = f"assets/maps/{slug}.jpg"
    im_opt.save(GAME_ROOT / map_rel, "JPEG", quality=85, optimize=True, progressive=True)

    # Generate FX texture at 512px wide: R=height relief, G=water, B=lights/windows
    fx_w = 512
    fx_h = max(64, int(round(im.height * fx_w / im.width)))
    small = im.resize((fx_w, fx_h), Image.Resampling.LANCZOS)
    rgb = np.asarray(small, dtype=np.float32)
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Water detection: cool blue-teal pixels excluding white snow & cream parchment banners
    is_snow = (lum > 208) & (np.abs(r - b) < 28)
    blue_excess = b - r
    green_balance = g - r
    if biome == "winter":
        water_raw = ((blue_excess > 14) & (b > 118) & (r < 192) & (~is_snow)).astype(np.float32)
    else:
        water_raw = (
            (blue_excess > 10)
            & (b > 102)
            & (r < 196)
            & (green_balance > -6)
            & (~is_snow)
        ).astype(np.float32)
    # Remove tiny noise, keep rivers/lakes smooth
    water_blur = box_blur_2d(water_raw, 2)
    water = np.clip((water_blur - 0.25) / 0.55, 0.0, 1.0)
    # Slightly suppress water inside compass rose/title corner (top-left)
    yy, xx = np.mgrid[0:fx_h, 0:fx_w].astype(np.float32)
    yn, xn = yy / fx_h, xx / fx_w
    corner_mask = ((xn < 0.20) & (yn < 0.28)).astype(np.float32)
    scale_mask = ((xn > 0.80) & (yn > 0.88)).astype(np.float32)
    water *= (1.0 - 0.85 * corner_mask) * (1.0 - scale_mask)
    if slug == "kingdom":
        water *= np.clip((yn - 0.13) / 0.08, 0.0, 1.0)
    water = box_blur_2d(water, 1)

    # Height relief: perspective slope (north higher) + softened luminance structure - water valleys
    slope = (1.0 - yn) * 0.55
    lum_soft = box_blur_2d(lum / 255.0, 8)
    lum_detail = box_blur_2d(lum / 255.0, 2)
    height = slope + (lum_soft * 0.35 + lum_detail * 0.22) - water * 0.38
    # Boost northern snow mountains slightly on kingdom map
    if slug == "kingdom":
        height += np.clip((0.35 - yn) / 0.35, 0.0, 1.0) * 0.18
    h_min, h_max = float(np.percentile(height, 2)), float(np.percentile(height, 98))
    height = np.clip((height - h_min) / max(1e-5, h_max - h_min), 0.0, 1.0)
    height = box_blur_2d(height, 2)

    # Warm window / lantern glow mask: small warm amber highlights or dark-bordered ochre spots near villages
    # Exclude cream parchment banners by requiring saturation and avoiding huge bright blocks
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = (max_c - min_c) / np.maximum(1.0, max_c)
    warmth = (r - b) / 255.0
    local_mean = box_blur_2d(lum, 5)
    local_dark = np.clip((local_mean - lum) / 55.0, 0.0, 1.0)
    warm_dot = np.clip((warmth - 0.12) / 0.35, 0.0, 1.0) * np.clip((sat - 0.18) / 0.4, 0.0, 1.0)
    # Also pick warm yellow streetlamp dots (brighter than surroundings & warm)
    lamp = np.clip((lum - local_mean - 18.0) / 40.0, 0.0, 1.0) * np.clip((warmth - 0.14) / 0.3, 0.0, 1.0)
    glow = np.clip(warm_dot * local_dark * 1.6 + lamp * 1.5, 0.0, 1.0)
    # Suppress border frame, title/compass, and water
    edge = np.clip(np.minimum(np.minimum(xn, 1.0 - xn), np.minimum(yn, 1.0 - yn)) / 0.04, 0.0, 1.0)
    glow *= (1.0 - water) * (1.0 - corner_mask) * (1.0 - scale_mask) * edge
    glow = box_blur_2d(glow, 1)
    glow = np.clip(glow * 2.1, 0.0, 1.0)
    if slug == "kingdom":
        # Restrict night lantern glow on the Kingdom Map to populated settlements
        # so yellow wheat fields and orange autumn forests stay cool moonlit indigo.
        settlement_zones = [
            (0.555, 0.585, 0.165, 0.145, 1.00),  # Central Walled City
            (0.820, 0.690, 0.120, 0.120, 0.95),  # East Town / Plate / Harbor
            (0.635, 0.890, 0.075, 0.055, 0.95),  # Seaside Boardwalk
            (0.900, 0.800, 0.070, 0.060, 0.90),  # Grand Tour
            (0.685, 0.120, 0.085, 0.050, 1.00),  # Christmas Village & Winterville
            (0.590, 0.200, 0.025, 0.022, 0.85),  # Christmas Ornaments cottage
            (0.495, 0.145, 0.036, 0.042, 0.90),  # Mystical Castles
            (0.180, 0.340, 0.035, 0.036, 0.85),  # King Arthur Castle
            (0.070, 0.415, 0.026, 0.026, 0.80),  # Welsh Cottage
            (0.280, 0.230, 0.052, 0.032, 0.85),  # Irish Cottages
            (0.380, 0.285, 0.022, 0.026, 0.85),  # Haunted House (tight)
            (0.835, 0.225, 0.024, 0.032, 0.85),  # Churches & Chapels
            (0.295, 0.930, 0.040, 0.030, 0.80),  # West Country cottages
        ]
        s_mask = np.zeros((fx_h, fx_w), dtype=np.float32)
        for cx, cy, sx, sy, wt in settlement_zones:
            s_mask += wt * np.exp(-0.5 * (((xn - cx) / sx) ** 2 + ((yn - cy) / sy) ** 2)).astype(np.float32)
        glow = np.power(glow, 1.3) * np.clip(s_mask, 0.0, 1.0)

    fx_rgb = np.stack([height, water, glow], axis=-1)
    fx_u8 = np.clip(fx_rgb * 255.0, 0, 255).astype(np.uint8)
    fx_rel = f"assets/maps/{slug}-fx.png"
    Image.fromarray(fx_u8, "RGB").save(GAME_ROOT / fx_rel, "PNG", optimize=True)
    return map_rel, fx_rel, im_opt.width, im_opt.height


def generate_sketch_from_photo(src_path: Path, dst_path: Path) -> bool:
    """
    Create a crisp white-paper-and-ink architectural sketch from a studio cottage photo.
    Removes uniform blue/solid background via border flood-fill, keeps largest connected
    component (dropping the 'KT' corner watermark), renders clean sepia/graphite linework
    over soft white paper fill.
    """
    try:
        im = Image.open(src_path).convert("RGB")
    except Exception:
        return False

    # Resize to consistent working resolution
    target_h = 260
    scale = target_h / max(1, im.height)
    w = max(80, int(round(im.width * scale)))
    im = im.resize((w, target_h), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)

    # Build per-row background estimate from left/right 4px margins (handles studio sweeps & horizon lines!)
    left_strip = arr[:, 0:4, :]
    right_strip = arr[:, -4:, :]
    side_strip = np.concatenate([left_strip, right_strip], axis=1)
    row_bg = np.median(side_strip, axis=1)  # (H, 3)
    # Smooth row_bg vertically slightly
    for c in range(3):
        row_bg[:, c] = np.convolve(np.pad(row_bg[:, c], 3, mode="edge"), np.ones(7) / 7.0, mode="valid")
    dist_row = np.linalg.norm(arr - row_bg[:, None, :], axis=2)

    # Global top-band background color (classic blue studio backdrop)
    top_med = np.median(arr[0:6, :, :].reshape(-1, 3), axis=0)
    dist_top = np.linalg.norm(arr - top_med[None, None, :], axis=2)
    dist = np.minimum(dist_row, dist_top)

    # Check if the photo actually has a clean studio blue/uniform backdrop
    edge_dist = np.concatenate([dist_top[0:5, :].ravel(), dist_row[:, 0:3].ravel(), dist_row[:, -3:].ravel()])
    if float(np.percentile(edge_dist, 80)) > 36.0:
        return False

    # Flood fill background from all 4 borders
    threshold = 30.0
    bg_candidate = (dist < threshold) | ((arr[:, :, 2] > arr[:, :, 0] + 16) & (arr[:, :, 2] > arr[:, :, 1] + 2) & (dist < 62.0))
    # Also allow neutral bright studio backdrop sweeps matching either margin
    bg_candidate |= (dist_row < 24.0) & (np.abs(arr[:, :, 0] - arr[:, :, 1]) < 26)
    is_bg = np.zeros((target_h, w), dtype=bool)
    from collections import deque
    q = deque()
    for x in range(w):
        if bg_candidate[0, x]:
            is_bg[0, x] = True
            q.append((0, x))
        if bg_candidate[target_h - 1, x]:
            is_bg[target_h - 1, x] = True
            q.append((target_h - 1, x))
    for y in range(target_h):
        if bg_candidate[y, 0]:
            is_bg[y, 0] = True
            q.append((y, 0))
        if bg_candidate[y, w - 1]:
            is_bg[y, w - 1] = True
            q.append((y, w - 1))

    # Reject if borders didn't flood fill strongly
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < target_h and 0 <= nx < w and not is_bg[ny, nx] and bg_candidate[ny, nx]:
                is_bg[ny, nx] = True
                q.append((ny, nx))

    fg = ~is_bg
    # Keep only the largest connected foreground component (drops 'KT' logo!)
    visited = np.zeros_like(fg)
    best_comp = []
    for y in range(target_h):
        for x in range(w):
            if fg[y, x] and not visited[y, x]:
                comp = []
                cq = deque([(y, x)])
                visited[y, x] = True
                while cq:
                    py, px = cq.popleft()
                    comp.append((py, px))
                    for ny, nx in ((py - 1, px), (py + 1, px), (py, px - 1), (py, px + 1)):
                        if 0 <= ny < target_h and 0 <= nx < w and fg[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            cq.append((ny, nx))
                if len(comp) > len(best_comp):
                    best_comp = comp

    total_px = target_h * w
    fg_ratio = len(best_comp) / total_px
    if fg_ratio < 0.16 or fg_ratio > 0.68:
        return False

    mask = np.zeros((target_h, w), dtype=np.float32)
    for py, px in best_comp:
        mask[py, px] = 1.0

    # Reject sketches that still touch left/right image edges heavily (likely a leftover backdrop slab!)
    left_touch = float(np.mean(mask[:, 0:3]))
    right_touch = float(np.mean(mask[:, -3:]))
    if left_touch > 0.08 or right_touch > 0.08:
        return False
    # Reject if any single row is almost completely flat bright uniform backdrop inside mask
    lum_full = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    wide_rows = np.sum(mask, axis=1) > (w * 0.88)
    if int(np.sum(wide_rows)) > 8:
        return False
    # Check interior texture variance — real cottages have rich detail, slabs are flat
    gx_chk = np.abs(lum_full[:, 2:] - lum_full[:, :-2])
    inner_mask = mask[:, 1:-1] > 0.5
    if float(np.mean(gx_chk[inner_mask] < 3.0)) > 0.42:
        return False

    # Trim empty margins
    ys, xs = np.where(mask > 0.5)
    y0, y1 = max(0, int(ys.min()) - 4), min(target_h, int(ys.max()) + 5)
    x0, x1 = max(0, int(xs.min()) - 4), min(w, int(xs.max()) + 5)
    arr_c = arr[y0:y1, x0:x1]
    mask_c = mask[y0:y1, x0:x1]

    # Soft luminance & Sobel edges for crisp architectural sketch lines
    lum = 0.299 * arr_c[:, :, 0] + 0.587 * arr_c[:, :, 1] + 0.114 * arr_c[:, :, 2]
    lum_s = box_blur_2d(lum, 1)
    gx = np.zeros_like(lum_s)
    gy = np.zeros_like(lum_s)
    gx[:, 1:-1] = (lum_s[:, 2:] - lum_s[:, :-2]) * 0.5
    gy[1:-1, :] = (lum_s[2:, :] - lum_s[:-2, :]) * 0.5
    grad = np.sqrt(gx * gx + gy * gy)

    # Outer silhouette contour
    mask_soft = box_blur_2d(mask_c, 1)
    mgx = np.zeros_like(mask_soft)
    mgy = np.zeros_like(mask_soft)
    mgx[:, 1:-1] = (mask_soft[:, 2:] - mask_soft[:, :-2]) * 0.5
    mgy[1:-1, :] = (mask_soft[2:, :] - mask_soft[:-2, :]) * 0.5
    contour = np.sqrt(mgx * mgx + mgy * mgy)

    # Pencil/ink shading for darker roofs & timber framing
    lum_norm = np.clip((lum_s - np.percentile(lum_s[mask_c > 0.5], 5)) / max(1.0, (np.percentile(lum_s[mask_c > 0.5], 95) - np.percentile(lum_s[mask_c > 0.5], 5))), 0.0, 1.0)
    internal_line = np.clip((grad - 7.5) / 26.0, 0.0, 1.0)
    # Subtle cross-hatch tone in shadowed areas
    hh, ww = lum_norm.shape
    yy, xx = np.mgrid[0:hh, 0:ww]
    hatch = (((xx + yy) % 4 == 0).astype(np.float32) * 0.28 + ((xx - yy) % 6 == 0).astype(np.float32) * 0.18)
    shadow_tone = np.clip((0.46 - lum_norm) / 0.46, 0.0, 1.0) * (0.28 + hatch * 0.85)
    outline = np.clip(contour * 3.1, 0.0, 1.0)

    ink_strength = np.clip(internal_line * 0.88 + shadow_tone * 0.55 + outline * 0.95, 0.0, 1.0)

    # Fill interior with crisp warm-white paper (#fbfaf5) and draw sepia-slate ink (#333d47)
    paper_rgb = np.array([251.0, 250.0, 245.0], dtype=np.float32)
    ink_rgb = np.array([62.0, 74.0, 86.0], dtype=np.float32)
    # Tiny hint of soft blue-gray wash matching storyboard sketch look
    wash_rgb = np.array([218.0, 226.0, 232.0], dtype=np.float32)
    wash_amt = np.clip((0.55 - lum_norm) * 0.45, 0.0, 0.35)[..., None]
    base_rgb = paper_rgb * (1.0 - wash_amt) + wash_rgb * wash_amt
    out_rgb = base_rgb * (1.0 - ink_strength[..., None]) + ink_rgb * ink_strength[..., None]

    alpha = np.clip(mask_c * 255.0 + outline * 210.0, 0.0, 255.0)
    rgba = np.dstack([np.clip(out_rgb, 0, 255), alpha]).astype(np.uint8)
    out_im = Image.fromarray(rgba, "RGBA")
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    out_im.save(dst_path, "PNG", optimize=True)
    return True


def parse_piece_md(md_path: Path, col_id: str, col_name: str, dwkb_dir: Path) -> dict:
    txt = md_path.read_text(encoding="utf-8", errors="replace")
    lines = txt.splitlines()

    title = md_path.stem
    for line in lines:
        if line.startswith("# "):
            title = line[2:].strip()
            break

    # Extract main image reference before first H2
    pre_h2 = txt.split("## ", 1)[0]
    main_img_ref = None
    m_img = re.search(r"!\[[^\]]*\]\(([^)]+)\)", pre_h2)
    if m_img:
        main_img_ref = unquote_md_path(m_img.group(1))

    # Extract Details table fields
    fields = {}
    details_m = re.search(r"## Details\s*\n(.*?)(?=\n## |\Z)", txt, re.S)
    source_url = None
    if details_m:
        for line in details_m.group(1).splitlines():
            row_m = re.match(r"^\|\s*\*\*([^*]+)\*\*\s*\|\s*(.*?)\s*\|$", line.strip())
            if row_m:
                k = row_m.group(1).strip()
                raw_v = row_m.group(2).strip()
                if k == "Source":
                    source_url = extract_link_url(raw_v) or clean_md_value(raw_v)
                else:
                    fields[k] = clean_md_value(raw_v)

    def get_section(name: str) -> str:
        sm = re.search(rf"## {re.escape(name)}\s*\n(.*?)(?=\n## |\Z)", txt, re.S)
        return sm.group(1).strip() if sm else ""

    comments = get_section("Comments")
    restyling_details = get_section("Restyling Details")
    data_notes = get_section("Data Notes")

    piece_slug = f"{col_id}__{slugify(title)}"

    # Copy main photo
    photo_rel = None
    src_photo_path = None
    if main_img_ref:
        cand = (md_path.parent / main_img_ref).resolve()
        if cand.exists() and cand.is_file():
            ext = cand.suffix.lower() or ".jpg"
            dst = ASSETS_COTTAGES / f"{piece_slug}{ext}"
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(cand, dst)
            photo_rel = f"assets/cottages/{dst.name}"
            src_photo_path = cand

    # Mould Variations Gallery
    gallery = []
    gal_sec = get_section("Mould Variations Gallery")
    if gal_sec:
        cur_label = "Variation"
        for line in gal_sec.splitlines():
            hm = re.match(r"^###\s+(.+)$", line.strip())
            if hm:
                cur_label = hm.group(1).strip()
                continue
            im_m = re.search(r"!\[[^\]]*\]\(([^)]+)\)", line)
            if im_m:
                ref = unquote_md_path(im_m.group(1))
                cand = (md_path.parent / ref).resolve()
                if cand.exists() and cand.is_file():
                    ext = cand.suffix.lower() or ".jpg"
                    vslug = slugify(cur_label)
                    dst = ASSETS_COTTAGES / f"{piece_slug}-{vslug}{ext}"
                    shutil.copy2(cand, dst)
                    gallery.append({
                        "label": cur_label,
                        "photo": f"assets/cottages/{dst.name}",
                    })

    # Parse typed helpers
    year_str = fields.get("Year Introduced", "")
    year_m = re.search(r"\d{4}", year_str)
    year_num = int(year_m.group(0)) if year_m else None

    retired_str = fields.get("Retired", "")
    is_retired = retired_str.lower().startswith("yes")
    ret_year_m = re.search(r"\d{4}", retired_str)
    retired_year = int(ret_year_m.group(0)) if ret_year_m else None

    ltd_str = fields.get("Limited Edition", "")
    is_ltd = ltd_str.lower().startswith("yes")

    restyled_str = fields.get("Restyled", "")
    is_restyled = restyled_str.lower().startswith("yes")

    mouse_owl = fields.get("Mouse / Owl", "None")
    if mouse_owl in ("—", "-", ""):
        mouse_owl = "None"

    return {
        "id": piece_slug,
        "name": title,
        "sortName": fields.get("Database Sort Name", title),
        "collectionId": col_id,
        "collectionName": col_name,
        "type": fields.get("Type", "Cottage"),
        "yearIntroduced": year_num,
        "yearIntroducedRaw": year_str or "Unknown",
        "restyled": restyled_str or "No",
        "isRestyled": is_restyled,
        "retired": retired_str or "No",
        "isRetired": is_retired,
        "retiredYear": retired_year,
        "limitedEdition": ltd_str or "No",
        "isLimitedEdition": is_ltd,
        "manufacturer": fields.get("Manufacturer", "Unknown"),
        "mouldVariations": fields.get("Mould Variations", ""),
        "originalIssuePrice": fields.get("Original Issue Price", ""),
        "height": fields.get("Height", ""),
        "width": fields.get("Width", ""),
        "depth": fields.get("Depth", ""),
        "weight": fields.get("Weight", ""),
        "mouseOwl": mouse_owl,
        "mouseOwlLocation": fields.get("Mouse / Owl Location", ""),
        "catalogId": fields.get("Catalog ID", ""),
        "description": fields.get("Description", ""),
        "sourceUrl": source_url,
        "comments": comments,
        "restylingDetails": restyling_details,
        "dataNotes": data_notes,
        "photo": photo_rel,
        "gallery": gallery,
        "sketch": None,
        "_srcPhoto": str(src_photo_path) if src_photo_path else None,
    }


def main():
    dwkb_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DWKB
    if not dwkb_dir.exists():
        print(f"DWKB not found: {dwkb_dir}", file=sys.stderr)
        sys.exit(1)

    # Clear generated assets so reruns stay clean
    for d in (ASSETS_MAPS, ASSETS_COTTAGES, ASSETS_SKETCHES):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    print("1/4 Processing Kingdom Map & FX mask...")
    kingdom_src = dwkb_dir / "Kingdom of David Winter Map.jpg"
    k_map, k_fx, k_w, k_h = optimize_map_and_fx(kingdom_src, "kingdom", biome="kingdom")

    print("2/4 Parsing 42 collections and 607 pieces...")
    root_readme = (dwkb_dir / "README.md").read_text(encoding="utf-8")
    col_block = re.search(r"## Collections\s*\n\n(.+?)\n\n## ", root_readme, re.S)
    if not col_block:
        raise RuntimeError("Could not locate Collections table in DWKB README.md")

    collections = []
    pieces = []

    for line in col_block.group(1).splitlines():
        if not line.startswith("| ["):
            continue
        m = re.match(r"^\|\s*\[([^\]]+)\]\(\./([^)]+)/README\.md\)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|$", line.strip())
        if not m:
            continue
        col_name = m.group(1).strip()
        col_folder = unquote_md_path(m.group(2))
        col_path = dwkb_dir / col_folder
        col_id = slugify(col_name)
        biome = COLLECTION_BIOMES.get(col_id, "meadow")

        # Read collection README metadata
        c_readme = (col_path / "README.md").read_text(encoding="utf-8", errors="replace")
        def cfield(label: str) -> str:
            fm = re.search(rf"\|\s*\*\*{re.escape(label)}\*\*\s*\|\s*([^|]+)\|", c_readme)
            return clean_md_value(fm.group(1)) if fm else ""

        c_src_m = re.search(r"\|\s*\*\*Source\*\*\s*\|\s*([^|]+)\|", c_readme)
        c_source = extract_link_url(c_src_m.group(1)) if c_src_m else None

        map_file = col_path / "Map.jpg"
        has_map = map_file.exists()
        map_rel = fx_rel = None
        map_w = map_h = None
        if has_map:
            map_rel, fx_rel, map_w, map_h = optimize_map_and_fx(map_file, col_id, biome=biome)

        # Parse all piece markdowns in this collection
        col_pieces = []
        cottages_dir = col_path / "Cottages"
        for md_path in sorted(cottages_dir.glob("*.md")):
            piece = parse_piece_md(md_path, col_id, col_name, dwkb_dir)
            col_pieces.append(piece)

        col_pieces.sort(key=lambda p: p["name"].lower())
        pieces.extend(col_pieces)

        year_raw = m.group(3).strip()
        y_m = re.search(r"\d{4}", year_raw)

        collections.append({
            "id": col_id,
            "name": col_name,
            "shortName": SHORT_LABELS.get(col_name, col_name),
            "collectionId": cfield("Collection ID"),
            "yearIntroduced": int(y_m.group(0)) if y_m else None,
            "releaseSpan": cfield("Release Span") or year_raw,
            "pieceCount": len(col_pieces),
            "retiredCount": sum(1 for p in col_pieces if p["isRetired"]),
            "ltdEdCount": sum(1 for p in col_pieces if p["isLimitedEdition"]),
            "restyledCount": sum(1 for p in col_pieces if p["isRestyled"]),
            "photoCount": sum(1 for p in col_pieces if p["photo"]),
            "manufacturers": cfield("Manufacturers"),
            "mouseOwlSummary": cfield("Mouse / Owl Breakdown"),
            "hasMap": has_map,
            "mapImage": map_rel,
            "fxImage": fx_rel,
            "mapWidth": map_w,
            "mapHeight": map_h,
            "biome": biome,
            "sourceUrl": c_source,
            "pieceIds": [p["id"] for p in col_pieces],
        })

    print(f"   Parsed {len(collections)} collections, {len(pieces)} pieces.")

    print("3/4 Generating clean ink-and-paper cottage sketches for Title Screen...")
    # Prioritize Cottages with photos across collections for diverse skylines
    sketch_candidates = [p for p in pieces if p["_srcPhoto"] and p["type"] == "Cottage"]
    # Shuffle deterministically so every collection contributes
    by_col: dict[str, list] = {}
    for p in sketch_candidates:
        by_col.setdefault(p["collectionId"], []).append(p)
    round_robin = []
    max_len = max((len(v) for v in by_col.values()), default=0)
    for i in range(max_len):
        for cid in sorted(by_col.keys()):
            if i < len(by_col[cid]):
                round_robin.append(by_col[cid][i])

    sketch_paths = []
    target_sketches = 96
    for p in round_robin:
        if len(sketch_paths) >= target_sketches:
            break
        src = Path(p["_srcPhoto"])
        dst = ASSETS_SKETCHES / f"{p['id']}.png"
        if generate_sketch_from_photo(src, dst):
            rel = f"assets/sketches/{dst.name}"
            p["sketch"] = rel
            sketch_paths.append({
                "pieceId": p["id"],
                "name": p["name"],
                "collectionId": p["collectionId"],
                "path": rel,
            })

    # Clean private field
    for p in pieces:
        p.pop("_srcPhoto", None)

    print(f"   Generated {len(sketch_paths)} clean cottage sketches.")

    print("4/4 Writing data/dwkb.json...")
    db = {
        "meta": {
            "sourceRepo": "joelalejandro/david-winter",
            "collectionCount": len(collections),
            "pieceCount": len(pieces),
            "mappedCollectionCount": sum(1 for c in collections if c["hasMap"]),
            "photoCount": sum(1 for p in pieces if p["photo"]),
            "galleryPhotoCount": sum(len(p["gallery"]) for p in pieces),
            "sketchCount": len(sketch_paths),
        },
        "kingdom": {
            "id": "kingdom",
            "name": "Kingdom of David Winter",
            "mapImage": k_map,
            "fxImage": k_fx,
            "mapWidth": k_w,
            "mapHeight": k_h,
            "biome": "kingdom",
        },
        "sketches": sketch_paths,
        "collections": collections,
        "pieces": pieces,
    }
    out_file = DATA_DIR / "dwkb.json"
    out_file.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"   Wrote {out_file} ({out_file.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
