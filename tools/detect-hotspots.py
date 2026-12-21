#!/usr/bin/env python3
"""
Detect parchment label banners on Kingdom + 10 district maps using color segmentation + Tesseract OCR.
Saves data/hotspots.json and debug overlays for visual inspection.
Run with: /usr/bin/python3 tools/detect-hotspots.py
"""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
from collections import deque
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

GAME_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = GAME_ROOT / "data"
DEBUG_DIR = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/463b6fb5-2b99-4461-bd4d-1d078c92d1e0/scratch/debug_maps")

# Helpful aliases where illustrated map labels differ slightly from DWKB titles
KINGDOM_ALIASES = {
    "miscellaneous-david-winter-items": ["miscellaneous david winter items", "miscellaneous items"],
    "special-events-and-promotional-pieces": ["special events promotional", "special events & promotional", "special events"],
    "special-limited-edition-and-charity-pieces": ["special ltd ed charity", "special ltd ed & charity", "ltd ed charity"],
    "the-british-traditions-collection": ["british traditions"],
    "the-castle-collection": ["the castle collection", "castle collection"],
    "the-celebration-cottages-collection": ["celebration cottages"],
    "the-christmas-collection": ["the christmas collection", "christmas collection"],
    "the-christmas-ornaments-collection": ["christmas ornaments"],
    "the-churches-and-chapels-of-britain-collection": ["churches chapels of britain", "churches & chapels"],
    "the-collectors-guild-collection": ["the collectors guild", "collectors guild"],
    "the-crack-the-code-collection": ["crack the code"],
    "the-david-winter-cameos": ["david winter cameos", "cameos"],
    "the-david-winter-plate-collection": ["david winter plate collection", "plate collection"],
    "the-david-winter-scenes": ["david winter scenes"],
    "the-dinner-party-collection": ["the dinner party", "dinner party"],
    "the-eccentrics-collection": ["the eccentrics", "eccentrics"],
    "the-english-village-collection": ["the english village", "english village"],
    "the-forest-of-dean-collection": ["the forest of dean", "forest of dean"],
    "the-garden-cottages-of-england-collection": ["garden cottages of england", "garden cottages"],
    "the-grand-tour-collection": ["the grand tour", "grand tour"],
    "the-haunted-house-collection": ["the haunted house", "haunted house"],
    "the-heart-of-england-series": ["the heart of england", "heart of england"],
    "the-irish-collection": ["the irish collection", "irish collection"],
    "the-king-arthur-collection": ["the king arthur collection", "king arthur"],
    "the-main-collection": ["the main collection", "main collection"],
    "the-midlands-collection": ["the midlands"],
    "the-mystical-castles-of-britain-collection": ["the mystical castles of britain", "mystical castles"],
    "the-pilgrims-way-collection": ["the pilgrims way", "pilgrims way"],
    "the-porridge-pot-alley-collection": ["porridge pot alley"],
    "the-pubs-and-taverns-of-england-collection": ["pubs taverns of england", "pubs & taverns"],
    "the-scottish-collection": ["the scottish collection", "scottish collection"],
    "the-seaside-boardwalk-collection": ["the seaside boardwalk", "seaside boardwalk"],
    "the-sherwood-forest-collection": ["the sherwood forest", "sherwood forest"],
    "the-shires": ["the shires", "shires"],
    "the-southdowns-collection": ["the southdowns", "southdowns"],
    "the-tiny-series": ["the tiny series", "tiny series"],
    "the-traditional-crafts-collection": ["traditional crafts"],
    "the-victorian-rhyme-collection": ["victorian rhyme"],
    "the-welsh-collection": ["the welsh collection", "welsh collection"],
    "the-west-country-collection": ["the west country", "west country"],
    "the-winter-chronicles-collection": ["the winter chronicles", "winter chronicles"],
    "the-winterville-collection": ["the winterville collection", "winterville"],
}


def norm_text(s: str) -> str:
    s = s.lower()
    s = s.replace("&", " ").replace("'", "").replace("’", "").replace('"', "")
    s = s.replace("hogmany", "hogmanay")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def run_tesseract_on_crop(crop: Image.Image, psm: int = 6) -> str:
    # Upscale 3x, grayscale, increase contrast, add white border
    cw, ch = crop.size
    up = crop.resize((cw * 3, ch * 3), Image.Resampling.BICUBIC).convert("L")
    up = ImageOps.autocontrast(up, cutoff=2)
    arr = np.asarray(up, dtype=np.uint8)
    # Soft threshold keeping ink dark and parchment white
    thresh = int(np.percentile(arr, 32))
    bw = np.where(arr < max(95, min(165, thresh + 22)), 0, 255).astype(np.uint8)
    im_bw = Image.fromarray(bw, "L")
    im_pad = ImageOps.expand(im_bw, border=16, fill=255)
    with tempfile.NamedTemporaryFile(suffix=".png", delete=True) as tmp:
        im_pad.save(tmp.name)
        try:
            res = subprocess.run(
                ["tesseract", tmp.name, "stdout", "--psm", str(psm), "--oem", "3"],
                capture_output=True,
                text=True,
                timeout=8,
            )
            return re.sub(r"\s+", " ", res.stdout).strip()
        except Exception:
            return ""


def detect_banner_boxes(img_path: Path, is_winter: bool = False) -> list[tuple[int, int, int, int]]:
    """
    Detect cream/parchment rectangular label banners in the illustrated maps.
    Uses a downscaled image for connected components of bright warm-cream regions.
    """
    im = Image.open(img_path).convert("RGB")
    full_w, full_h = im.size
    work_w = 1600 if full_w >= 2800 else 1024
    work_h = int(round(full_h * work_w / full_w))
    small = im.resize((work_w, work_h), Image.Resampling.LANCZOS)
    arr = np.asarray(small, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Parchment banners are bright, warm cream (R >= G >= B, R-B moderate), with dark outline/text
    if is_winter:
        # Distinguish warm cream parchment banner from cool blue-white snow
        banner_bg = (
            (r > 210)
            & (g > 196)
            & (b > 160)
            & (r - b >= 14)
            & (r - b <= 78)
            & (r >= g - 4)
            & (g >= b - 2)
        )
    else:
        banner_bg = (
            (r > 216)
            & (g > 205)
            & (b > 170)
            & (r - b >= 8)
            & (r - b <= 72)
            & (r >= g - 5)
            & (g >= b - 4)
        )

    # Also allow text pixels inside banners by checking local fill on a dilated copy?
    # Better: find connected components of banner_bg, allowing 1-2px gaps across thin serif letters
    # Simple morphological horizontal/vertical closing in numpy
    def dilate(m: np.ndarray, rx: int, ry: int) -> np.ndarray:
        out = m.copy()
        for dx in range(-rx, rx + 1):
            if dx == 0:
                continue
            shifted = np.zeros_like(m)
            if dx > 0:
                shifted[:, dx:] = m[:, :-dx]
            else:
                shifted[:, :dx] = m[:, -dx:]
            out |= shifted
        out2 = out.copy()
        for dy in range(-ry, ry + 1):
            if dy == 0:
                continue
            shifted = np.zeros_like(out)
            if dy > 0:
                shifted[dy:, :] = out[:-dy, :]
            else:
                shifted[:dy, :] = out[-dy:, :]
            out2 |= shifted
        return out2

    closed = dilate(banner_bg, 2, 1)
    # Exclude extreme top-left title & bottom-right scale bar
    yy, xx = np.mgrid[0:work_h, 0:work_w]
    yn = yy / work_h
    xn = xx / work_w
    closed[(xn < 0.22) & (yn < 0.30)] = False
    closed[(xn > 0.80) & (yn > 0.89)] = False
    # Exclude outer frame margin
    closed[(xn < 0.012) | (xn > 0.988) | (yn < 0.012) | (yn > 0.988)] = False

    # Connected components via BFS on downsampled mask
    visited = np.zeros_like(closed, dtype=bool)
    boxes = []
    for y in range(work_h):
        for x in range(work_w):
            if closed[y, x] and not visited[y, x]:
                q = deque([(y, x)])
                visited[y, x] = True
                minx = maxx = x
                miny = maxy = y
                count = 0
                while q:
                    cy, cx = q.popleft()
                    count += 1
                    if cx < minx: minx = cx
                    if cx > maxx: maxx = cx
                    if cy < miny: miny = cy
                    if cy > maxy: maxy = cy
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < work_h and 0 <= nx < work_w and closed[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                bw = maxx - minx + 1
                bh = maxy - miny + 1
                area_box = bw * bh
                fill = count / max(1, area_box)
                # Filter for realistic label banner sizes and rectangularity
                min_bw = 18 if full_w >= 2800 else 24
                min_bh = 9 if full_w >= 2800 else 11
                if min_bw <= bw <= 240 and min_bh <= bh <= 90 and fill >= 0.42:
                    # Check it actually contains dark ink text pixels inside!
                    patch = arr[miny:maxy + 1, minx:maxx + 1]
                    plum = 0.299 * patch[:, :, 0] + 0.587 * patch[:, :, 1] + 0.114 * patch[:, :, 2]
                    dark_ratio = float(np.mean(plum < 115))
                    bright_ratio = float(np.mean(plum > 195))
                    if 0.04 <= dark_ratio <= 0.48 and bright_ratio >= 0.45:
                        sx = full_w / work_w
                        sy = full_h / work_h
                        bx0 = max(0, int((minx - 2) * sx))
                        by0 = max(0, int((miny - 2) * sy))
                        bx1 = min(full_w, int((maxx + 3) * sx))
                        by1 = min(full_h, int((maxy + 3) * sy))
                        boxes.append((bx0, by0, bx1, by1))

    # Deduplicate overlapping boxes (keep tighter box with higher area if almost identical)
    boxes.sort(key=lambda b: (b[2] - b[0]) * (b[3] - b[1]), reverse=True)
    kept = []
    for b in boxes:
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        dup = False
        for k in kept:
            if k[0] <= cx <= k[2] and k[1] <= cy <= k[3]:
                dup = True
                break
        if not dup:
            kept.append(b)
    return kept


def run_full_map_ocr(img_path: Path) -> list[dict]:
    """Run Tesseract TSV on the entire map image as a secondary signal for missed labels."""
    im = Image.open(img_path).convert("RGB")
    full_w, full_h = im.size
    # Work at ~2048px wide
    gray = ImageOps.autocontrast(im.convert("L"), cutoff=1)
    with tempfile.NamedTemporaryFile(suffix=".png", delete=True) as tmp:
        gray.save(tmp.name)
        try:
            res = subprocess.run(
                ["tesseract", tmp.name, "stdout", "--psm", "11", "--oem", "3", "tsv"],
                capture_output=True,
                text=True,
                timeout=25,
            )
        except Exception:
            return []

    words = []
    for i, line in enumerate(res.stdout.splitlines()):
        if i == 0:
            continue
        parts = line.split("\t")
        if len(parts) < 12:
            continue
        try:
            conf = float(parts[10])
            text = parts[11].strip()
            if conf < 25 or len(text) < 2:
                continue
            x, y, w, h = int(parts[6]), int(parts[7]), int(parts[8]), int(parts[9])
            if x / full_w < 0.21 and y / full_h < 0.29:
                continue
            words.append({
                "text": text,
                "norm": norm_text(text),
                "x": x, "y": y, "w": w, "h": h,
                "cx": (x + w / 2) / full_w,
                "cy": (y + h / 2) / full_h,
                "line_id": f"{parts[2]}_{parts[3]}_{parts[4]}",
            })
        except ValueError:
            continue
    return words


def score_match(ocr_norm: str, target_norms: list[str]) -> float:
    if not ocr_norm:
        return 0.0
    best = 0.0
    o_tokens = set(ocr_norm.split())
    for tn in target_norms:
        if not tn:
            continue
        ratio = SequenceMatcher(None, ocr_norm, tn).ratio()
        t_tokens = set(tn.split())
        if t_tokens:
            overlap = len(o_tokens & t_tokens) / len(t_tokens)
            jaccard = len(o_tokens & t_tokens) / max(1, len(o_tokens | t_tokens))
            score = max(ratio, 0.55 * overlap + 0.45 * jaccard, 0.5 * ratio + 0.5 * overlap)
        else:
            score = ratio
        # Slight penalty for massive length mismatch
        if len(ocr_norm) > 0 and len(tn) > 0:
            lr = min(len(ocr_norm), len(tn)) / max(len(ocr_norm), len(tn))
            if lr < 0.45 and len(o_tokens & t_tokens) < 2:
                score *= 0.7
        if score > best:
            best = score
    return best


def match_map(map_id: str, img_path: Path, targets: list[dict], is_winter: bool = False) -> tuple[list[dict], list[str]]:
    im = Image.open(img_path).convert("RGB")
    full_w, full_h = im.size
    boxes = detect_banner_boxes(img_path, is_winter=is_winter)
    ocr_boxes = []
    for (x0, y0, x1, y1) in boxes:
        crop = im.crop((x0, y0, x1, y1))
        txt = run_tesseract_on_crop(crop, psm=6)
        if not txt or len(norm_text(txt)) < 2:
            txt = run_tesseract_on_crop(crop, psm=7)
        ocr_boxes.append({
            "box": (x0, y0, x1, y1),
            "cx": round(((x0 + x1) / 2) / full_w, 4),
            "cy": round(((y0 + y1) / 2) / full_h, 4),
            "bw": round((x1 - x0) / full_w, 4),
            "bh": round((y1 - y0) / full_h, 4),
            "text": txt,
            "norm": norm_text(txt),
        })

    # Score matrix: boxes x targets
    pairs = []
    for bi, ob in enumerate(ocr_boxes):
        for ti, tgt in enumerate(targets):
            s = score_match(ob["norm"], tgt["aliases"])
            if s >= 0.46:
                pairs.append((s, bi, ti))
    pairs.sort(key=lambda p: p[0], reverse=True)

    assigned_boxes = set()
    assigned_targets = {}
    for s, bi, ti in pairs:
        if bi in assigned_boxes or ti in assigned_targets:
            continue
        assigned_boxes.add(bi)
        assigned_targets[ti] = (ocr_boxes[bi], s, "banner-ocr")

    # Fallback: full-map TSV OCR for unmatched targets
    unmatched = [ti for ti in range(len(targets)) if ti not in assigned_targets]
    if unmatched:
        tsv_words = run_full_map_ocr(img_path)
        for ti in unmatched:
            tgt = targets[ti]
            # Look for best 1-word or line cluster
            line_groups: dict[str, list[dict]] = {}
            for w in tsv_words:
                line_groups.setdefault(w["line_id"], []).append(w)
            best_s = 0.0
            best_loc = None
            for lg in line_groups.values():
                lg_text = norm_text(" ".join(x["text"] for x in lg))
                s = score_match(lg_text, tgt["aliases"])
                if s > best_s:
                    best_s = s
                    cx = sum(x["cx"] for x in lg) / len(lg)
                    cy = sum(x["cy"] for x in lg) / len(lg)
                    best_loc = (round(cx, 4), round(cy, 4), lg_text)
            if best_s >= 0.62 and best_loc is not None:
                # Avoid colliding with already assigned spots too closely
                too_close = any(
                    abs(assigned_targets[k][0]["cx"] - best_loc[0]) < 0.025
                    and abs(assigned_targets[k][0]["cy"] - best_loc[1]) < 0.02
                    for k in assigned_targets
                )
                if not too_close:
                    assigned_targets[ti] = (
                        {"cx": best_loc[0], "cy": best_loc[1], "bw": 0.08, "bh": 0.03, "text": best_loc[2]},
                        best_s,
                        "tsv-ocr",
                    )

    results = []
    missing = []
    for ti, tgt in enumerate(targets):
        if ti in assigned_targets:
            ob, s, src = assigned_targets[ti]
            results.append({
                "id": tgt["id"],
                "label": tgt["label"],
                "x": ob["cx"],
                "y": ob["cy"],
                "w": ob["bw"],
                "h": ob["bh"],
                "confidence": round(s, 3),
                "source": src,
                "ocr": ob["text"],
            })
        else:
            missing.append(tgt["label"])

    # Draw debug overlay
    DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    dbg = im.copy()
    draw = ImageDraw.Draw(dbg)
    # Draw unmatched candidate boxes in cyan
    for bi, ob in enumerate(ocr_boxes):
        if bi not in assigned_boxes:
            x0, y0, x1, y1 = ob["box"]
            draw.rectangle([x0, y0, x1, y1], outline=(0, 200, 255), width=2)
    # Draw matched hotspots in lime/red
    for r in results:
        px, py = r["x"] * full_w, r["y"] * full_h
        col = (40, 220, 60) if r["confidence"] >= 0.72 else (255, 165, 0)
        draw.ellipse([px - 10, py - 10, px + 10, py + 10], fill=col, outline=(20, 20, 20), width=2)
        draw.rectangle([px + 12, py - 10, px + 12 + len(r["label"]) * 7, py + 8], fill=(20, 20, 20))
        draw.text((px + 14, py - 8), f"{r['label'][:24]} ({r['confidence']:.2f})", fill=(255, 255, 255))
    dbg_small = dbg.resize((min(1400, full_w), int(full_h * min(1400, full_w) / full_w)), Image.Resampling.LANCZOS)
    dbg_small.save(DEBUG_DIR / f"{map_id}.jpg", "JPEG", quality=82)

    return results, missing


def main():
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--maps", type=str, default="", help="Comma-separated collection slugs to process (skips kingdom)")
    parser.add_argument("--out", type=Path, default=DATA_DIR / "hotspots.json")
    args = parser.parse_args()

    only_maps = {s.strip() for s in args.maps.split(",") if s.strip()} if args.maps else None

    db = json.loads((DATA_DIR / "dwkb.json").read_text(encoding="utf-8"))
    pieces_by_id = {p["id"]: p for p in db["pieces"]}

    hotspots = {}

    if not only_maps:
        # 1. Kingdom Map
        print("Detecting Kingdom Map hotspots (42 districts)...")
        k_targets = []
        for c in db["collections"]:
            aliases = [norm_text(c["name"]), norm_text(c["shortName"])]
            aliases.extend(norm_text(a) for a in KINGDOM_ALIASES.get(c["id"], []))
            k_targets.append({
                "id": c["id"],
                "label": c["shortName"],
                "aliases": list(dict.fromkeys(aliases)),
            })
        k_res, k_miss = match_map("kingdom", GAME_ROOT / db["kingdom"]["mapImage"], k_targets, is_winter=False)
        hotspots["kingdom"] = k_res
        print(f"  kingdom: {len(k_res)}/{len(k_targets)} matched. Missing ({len(k_miss)}): {k_miss}")

    # 2. District Maps
    for c in db["collections"]:
        if not c["hasMap"]:
            continue
        if only_maps is not None and c["id"] not in only_maps:
            continue
        p_targets = []
        for pid in c["pieceIds"]:
            p = pieces_by_id[pid]
            al = [norm_text(p["name"]), norm_text(p["sortName"])]
            no_paren = norm_text(re.sub(r"\([^)]*\)", "", p["name"]))
            if no_paren and no_paren not in al:
                al.append(no_paren)
            no_the = re.sub(r"^the\s+", "", norm_text(p["name"]))
            if no_the and no_the not in al:
                al.append(no_the)
            p_targets.append({
                "id": p["id"],
                "label": p["name"],
                "aliases": list(dict.fromkeys(al)),
            })
        is_winter = c["biome"] == "winter"
        res, miss = match_map(c["id"], GAME_ROOT / c["mapImage"], p_targets, is_winter=is_winter)
        hotspots[c["id"]] = res
        print(f"  {c['id']}: {len(res)}/{len(p_targets)} matched. Missing ({len(miss)}): {miss[:12]}{'...' if len(miss) > 12 else ''}")

    out = args.out
    out.write_text(json.dumps(hotspots, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved {out} and debug overlays in {DEBUG_DIR}")


if __name__ == "__main__":
    main()
