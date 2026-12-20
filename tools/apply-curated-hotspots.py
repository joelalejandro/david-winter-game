#!/usr/bin/env python3
"""
Writes verified, dead-center hotspot coordinates for the Kingdom Map (42/42)
and all 10 completed District Maps (259/259 = 100% coverage) to data/hotspots.json.
Also generates verification overlay images in scratch/verified_maps/.
Run with: /usr/bin/python3 tools/apply-curated-hotspots.py
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from PIL import Image, ImageDraw

GAME_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = GAME_ROOT / "data"
OUT_DBG = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/463b6fb5-2b99-4461-bd4d-1d078c92d1e0/scratch/verified_maps")

def norm(s: str) -> str:
    s = s.lower().replace("&", "and").replace("'", "").replace("’", "").replace('"', "")
    s = s.replace("hogmany", "hogmanay")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

# Exact normalized (x, y) coordinates (0..1) read directly from 5% coordinate grids
KINGDOM_COORDS = {
    "the-mystical-castles-of-britain-collection": (0.500, 0.032),
    "the-christmas-collection": (0.680, 0.044),
    "the-winter-chronicles-collection": (0.918, 0.088),
    "the-winterville-collection": (0.795, 0.114),
    "the-scottish-collection": (0.374, 0.128),
    "the-christmas-ornaments-collection": (0.594, 0.165),
    "the-irish-collection": (0.292, 0.175),
    "the-churches-and-chapels-of-britain-collection": (0.852, 0.180),
    "the-haunted-house-collection": (0.382, 0.218),
    "the-forest-of-dean-collection": (0.706, 0.218),
    "the-sherwood-forest-collection": (0.556, 0.292),
    "the-crack-the-code-collection": (0.934, 0.292),
    "the-pilgrims-way-collection": (0.822, 0.332),
    "the-welsh-collection": (0.072, 0.360),
    "the-castle-collection": (0.456, 0.368),
    "the-king-arthur-collection": (0.186, 0.415),
    "the-eccentrics-collection": (0.620, 0.426),
    "special-events-and-promotional-pieces": (0.778, 0.448),
    "the-main-collection": (0.486, 0.464),
    "the-british-traditions-collection": (0.674, 0.472),
    "the-midlands-collection": (0.244, 0.494),
    "the-david-winter-scenes": (0.930, 0.494),
    "the-david-winter-plate-collection": (0.836, 0.514),
    "the-english-village-collection": (0.426, 0.530),
    "the-collectors-guild-collection": (0.540, 0.536),
    "the-porridge-pot-alley-collection": (0.654, 0.558),
    "the-dinner-party-collection": (0.558, 0.602),
    "the-shires": (0.122, 0.618),
    "the-traditional-crafts-collection": (0.380, 0.624),
    "the-victorian-rhyme-collection": (0.688, 0.646),
    "special-limited-edition-and-charity-pieces": (0.852, 0.654),
    "the-heart-of-england-series": (0.264, 0.676),
    "the-pubs-and-taverns-of-england-collection": (0.480, 0.676),
    "the-david-winter-cameos": (0.788, 0.712),
    "miscellaneous-david-winter-items": (0.930, 0.718),
    "the-tiny-series": (0.618, 0.728),
    "the-garden-cottages-of-england-collection": (0.268, 0.786),
    "the-southdowns-collection": (0.482, 0.820),
    "the-grand-tour-collection": (0.900, 0.816),
    "the-celebration-cottages-collection": (0.125, 0.860),
    "the-west-country-collection": (0.336, 0.932),
    "the-seaside-boardwalk-collection": (0.660, 0.952),
}

# Piece coordinates keyed by collection_id -> normalized piece name -> (x, y)
DISTRICT_COORDS = {
    "the-british-traditions-collection": {
        "guy fawkes": (0.408, 0.220),
        "grouse moor lodge": (0.806, 0.220),
        "burns reading room": (0.512, 0.376),
        "harvest barn": (0.752, 0.418),
        "st annes well": (0.642, 0.494),
        "blossom cottage": (0.224, 0.528),
        "the bull and bush": (0.412, 0.538),
        "knights castle": (0.854, 0.528),
        "the boathouse": (0.290, 0.654),
        "staffordshire vicarage": (0.592, 0.692),
        "stonecutters cottage": (0.742, 0.812),
        "pudding cottage": (0.404, 0.848),
    },
    "the-castle-collection": {
        "the kingmakers castle us version": (0.838, 0.218),
        "the guardian gate": (0.388, 0.248),
        "the guardian gate premier version": (0.598, 0.284),
        "bishopsgate": (0.214, 0.514),
        "bishopsgate premier version": (0.800, 0.514),
        "rochester castle us version": (0.506, 0.734),
        "st georges castle": (0.818, 0.782),
        "the castle wall": (0.200, 0.810),
    },
    "the-celebration-cottages-collection": {
        "celebration chapel premier version": (0.562, 0.194),
        "spring hollow": (0.732, 0.276),
        "sweetheart haven premier version": (0.652, 0.478),
        "spring hollow premier version": (0.842, 0.468),
        "celebration chapel": (0.200, 0.560),
        "mothers cottage": (0.772, 0.654),
        "sweetheart haven": (0.536, 0.694),
        "stork cottage boy": (0.668, 0.806),
        "stork cottage girl": (0.788, 0.818),
    },
    "the-churches-and-chapels-of-britain-collection": {
        "copse chapel": (0.844, 0.268),
        "thornhill chapel": (0.596, 0.290),
        "st christophers church": (0.356, 0.308),
        "st barbaras us version": (0.172, 0.684),
        "st barbaras": (0.800, 0.702),
        "the church of the good shepherd": (0.494, 0.748),
    },
    "special-limited-edition-and-charity-pieces": {
        "mad baron fourthrites folly": (0.494, 0.228),
        "the house that jim fixed": (0.682, 0.220),
        "quindene manor premier version": (0.822, 0.408),
        "quindene manor": (0.352, 0.472),
        "the cartwrights cottage": (0.624, 0.560),
        "gatekeepers cottage colourway version": (0.202, 0.608),
        "horatio pernicketys amorous intent": (0.794, 0.688),
        "newtown millhouse": (0.492, 0.734),
    },
    "the-christmas-collection": {
        "christmas in scotland and hogmanay": (0.380, 0.278),
        "a christmas carol": (0.580, 0.300),
        "ebenezer scrooges counting house": (0.520, 0.344),
        "christmas castle": (0.704, 0.346),
        "freds home": (0.822, 0.362),
        "the scrooge family home plaque": (0.642, 0.380),
        "mister fezziwigs emporium": (0.596, 0.412),
        "the scrooge family home": (0.460, 0.428),
        "miss belles christmas plaque": (0.888, 0.462),
        "scrooges school": (0.782, 0.478),
        "the scrooge family home premier version": (0.578, 0.490),
        "miss belles cottage premier version": (0.744, 0.552),
        "old joes beetling shop": (0.376, 0.572),
        "miss belles cottage": (0.398, 0.634),
        "tiny tim christmas plaque": (0.802, 0.688),
        "tiny tim": (0.514, 0.696),
        "tiny tim premier version": (0.640, 0.692),
        "mr bumbles": (0.900, 0.764),
        "bill and nancys house": (0.282, 0.834),
        "mr fang the magistrates house": (0.112, 0.850),
        "fagins hideout": (0.764, 0.856),
        "the bottle n glass": (0.432, 0.868),
        "mr brownlows": (0.580, 0.878),
    },
    "the-christmas-ornaments-collection": {
        "a christmas carol": (0.438, 0.106),
        "christmas in scotland and hogmanay": (0.592, 0.152),
        "ebenezer scrooges counting house": (0.868, 0.152),
        "mister fezziwigs emporium": (0.332, 0.172),
        "freds home": (0.722, 0.174),
        "fairytale castle": (0.448, 0.258),
        "old joes beetling shop": (0.900, 0.332),
        "scrooges school": (0.342, 0.342),
        "tomfools cottage": (0.626, 0.352),
        "will o the wisp": (0.774, 0.352),
        "the grange": (0.466, 0.410),
        "tudor manor house": (0.252, 0.444),
        "suffolk house": (0.116, 0.462),
        "miss belles": (0.698, 0.506),
        "what cottage": (0.382, 0.528),
        "porridge pot mouse": (0.852, 0.528),
        "flower shop": (0.542, 0.532),
        "the scrooge family home": (0.236, 0.596),
        "buttercup cottage": (0.448, 0.650),
        "robins merry mouse": (0.098, 0.664),
        "looking for santa": (0.592, 0.668),
        "plough farmstead": (0.764, 0.680),
        "punch stables": (0.900, 0.698),
        "jolly roger mouse": (0.330, 0.724),
        "seasons greetings": (0.198, 0.784),
        "yuletide cottage": (0.858, 0.834),
        "mead cottage": (0.536, 0.840),
        "christmouse tree": (0.624, 0.852),
        "holly berry cottage": (0.414, 0.864),
        "tiny tim": (0.278, 0.870),
        "the garden chapel": (0.742, 0.870),
        "stable mouse": (0.106, 0.876),
    },
    "the-collectors-guild-collection": {
        "bas relief plaque": (0.836, 0.102),
        "the black bess inn": (0.606, 0.096),
        "village scene": (0.478, 0.100),
        "robin hoods hideaway": (0.384, 0.122),
        "the pavilion": (0.744, 0.134),
        "queen elizabeth slept here": (0.278, 0.154),
        "coal shed": (0.916, 0.172),
        "the pottery": (0.652, 0.190),
        "the plucked ducks": (0.556, 0.240),
        "tomfools cottage": (0.822, 0.242),
        "the cobbler": (0.456, 0.258),
        "pershore mill": (0.774, 0.286),
        "home guard": (0.362, 0.318),
        "swan upping cottage": (0.628, 0.332),
        "15 lawncide road": (0.706, 0.348),
        "15 lawnside road": (0.706, 0.348),
        "buttercup cottage": (0.878, 0.354),
        "patricks water mill": (0.286, 0.372),
        "the candlemakers": (0.464, 0.456),
        "whileaway cottage": (0.812, 0.468),
        "on the riverbank": (0.544, 0.470),
        "irish water mill": (0.196, 0.486),
        "thameside": (0.642, 0.486),
        "the beekeepers": (0.376, 0.492),
        "friendship cottage": (0.918, 0.494),
        "ashe cottage": (0.728, 0.498),
        "will o the wisp": (0.088, 0.500),
        "the flower shop": (0.286, 0.548),
        "sextons": (0.824, 0.600),
        "the model dairy": (0.608, 0.604),
        "gardeners cottage": (0.186, 0.614),
        "plough farmstead": (0.416, 0.628),
        "punch stables": (0.506, 0.628),
        "thank you gift": (0.072, 0.654),
        "abbots": (0.696, 0.660),
        "signal box": (0.922, 0.674),
        "the joinery": (0.768, 0.696),
        "the coppicers cottage": (0.336, 0.710),
        "mistletoe cottage": (0.168, 0.728),
        "the charcoal burners": (0.246, 0.728),
        "the architects": (0.594, 0.740),
        "the gamekeeper": (0.084, 0.804),
        "tile makers cottage": (0.896, 0.808),
        "the maltings": (0.476, 0.836),
        "cedar span": (0.658, 0.848),
        "stale ale": (0.398, 0.858),
        "firkin cottage": (0.296, 0.870),
        "avebury crossing": (0.566, 0.874),
        "old iron bridge": (0.762, 0.874),
        "the station masters house": (0.186, 0.880),
        "the porters lodge": (0.094, 0.908),
    },
    "special-events-and-promotional-pieces": {
        "roof top point of sale": (0.304, 0.094),
        "card dispenser": (0.428, 0.116),
        "birth day cottage arches thwonce": (0.822, 0.122),
        "village scene point of sale": (0.530, 0.148),
        "birthstone wishing well": (0.638, 0.156),
        "the castle cottage of warwick": (0.926, 0.160),
        "arches thrice": (0.726, 0.162),
        "premier stockist plaque": (0.296, 0.208),
        "the kingmakers castle carnival edition": (0.362, 0.208),
        "wishing falls cottage": (0.846, 0.278),
        "up on the house top": (0.464, 0.304),
        "winter arch": (0.566, 0.298),
        "mini rochester castle paint your own version": (0.762, 0.338),
        "grumbleweeds potting shed": (0.308, 0.356),
        "grumbleweeds potting shed australian version": (0.382, 0.356),
        "whisper s cottage": (0.660, 0.356),
        "whispers cottage": (0.660, 0.356),
        "rochester castle carnival edition": (0.930, 0.376),
        "gold dealer plaque": (0.252, 0.422),
        "primrose cottage": (0.822, 0.440),
        "grumbleweeds potting shed oktoberfest version": (0.534, 0.468),
        "castle tower of windsor": (0.110, 0.470),
        "mini rochester castle": (0.708, 0.494),
        "october gales": (0.320, 0.506),
        "the truffleman s house uk version": (0.412, 0.508),
        "the trufflemans house uk version": (0.412, 0.508),
        "suffolk gardens uk version": (0.194, 0.534),
        "20th anniversary commemorative plaque rosemont": (0.630, 0.530),
        "20th anniversary commemorative plaque stratford": (0.770, 0.542),
        "the millennium at horseshoe bay": (0.900, 0.548),
        "bridgewater": (0.848, 0.588),
        "summer garden party eggars hill plaque": (0.072, 0.588),
        "20th anniversary commemorative plaque long beach": (0.576, 0.606),
        "suffolk gardens usa version": (0.264, 0.614),
        "the trufflemans house us and canada version": (0.448, 0.642),
        "richard iiis castle": (0.144, 0.656),
        "the stained glass studio uk version": (0.354, 0.684),
        "the guards van us and canada version": (0.922, 0.688),
        "july cottage": (0.788, 0.704),
        "a frosty day at mabons": (0.692, 0.712),
        "21st anniversary plaque us version": (0.618, 0.714),
        "the solent fortress us version": (0.214, 0.720),
        "the solent fortress uk version": (0.078, 0.746),
        "21st anniversary plaque uk version": (0.528, 0.752),
        "the guards van uk version": (0.888, 0.788),
        "the stained glass studio us and canada version": (0.414, 0.818),
        "mad hatters hat": (0.770, 0.838),
        "the mash house": (0.244, 0.864),
        "the den at abbotts end": (0.136, 0.870),
        "winter time": (0.338, 0.878),
        "mad hatters": (0.626, 0.878),
        "limestone brook": (0.494, 0.882),
    },
    "miscellaneous-david-winter-items": {
        "the triple oast poster": (0.930, 0.114),
        "the collectors book": (0.708, 0.118),
        "collectors catalogue": (0.634, 0.124),
        "guild pipe and smoking kit": (0.868, 0.128),
        "table mats": (0.556, 0.134),
        "coasters": (0.456, 0.134),
        "david winter cottages shop placard": (0.790, 0.136),
        "collectors catalogue cards": (0.378, 0.140),
        "the coaching inn candle base": (0.286, 0.146),
        "the retired range binder": (0.902, 0.242),
        "eggars hill visit gate": (0.706, 0.262),
        "collecting david winter cottages book": (0.514, 0.266),
        "collectors pocket book": (0.616, 0.268),
        "john hine studios paper carrier bag": (0.840, 0.268),
        "burns poetry audio cassette": (0.416, 0.300),
        "eggars hill visit plaque": (0.774, 0.308),
        "david winter rock": (0.312, 0.314),
        "the tale of pershore mill": (0.922, 0.362),
        "david winter cottages artist of the year poster": (0.588, 0.390),
        "david winter toby jug": (0.692, 0.394),
        "the printer and the bookbinder bookends": (0.836, 0.400),
        "british traditions books": (0.496, 0.428),
        "the video meet the artist": (0.402, 0.440),
        "tent cards black and white": (0.278, 0.480),
        "tent cards colour": (0.768, 0.488),
        "baroness hardunburys book of happy times ahead booklet": (0.924, 0.488),
        "village memories": (0.164, 0.486),
        "birthstone wishing well tile at winter in berkhamsted": (0.072, 0.496),
        "mad baron fourthrites spectacular audio cassette": (0.576, 0.522),
        "the directory": (0.848, 0.532),
        "mad baron fourthrites spectacular video": (0.678, 0.542),
        "david winter collectors guild badge": (0.326, 0.592),
        "david winter cottages guild sweat shirt": (0.416, 0.608),
        "mad baron fourthrites family history booklet": (0.506, 0.608),
        "pershore miller toby jug": (0.736, 0.620),
        "the maids of pershore mill audio cassette": (0.884, 0.630),
        "birthstone wishing well tile castle china shop warwick": (0.206, 0.618),
        "what mouse pin": (0.942, 0.662),
        "the david winter cottages collectors handbook 1992 93": (0.808, 0.666),
        "alice winter ltd edition print": (0.092, 0.680),
        "a collectors guide to david winter cottages book": (0.556, 0.706),
        "carnival 94 limited edition lledo promotional model van": (0.636, 0.712),
        "unborn david winter cottage": (0.174, 0.728),
        "an unborn david winter cottage": (0.174, 0.728),
        "british traditions tiles": (0.264, 0.728),
        "carnival 94 teddy bear": (0.758, 0.738),
        "david winter cottages 15 years medallion": (0.882, 0.738),
        "inside david winter cottages book": (0.454, 0.746),
        "carnival 93 poloshirt": (0.352, 0.756),
        "commemorative planter": (0.938, 0.790),
        "carnival 94 pen": (0.706, 0.806),
        "david winter collector badge": (0.818, 0.814),
        "eggars hill christmas plaque 1994": (0.892, 0.832),
        "castle china shop trufflemans house place mat": (0.592, 0.854),
        "david winter cottages collectors guild bag 1996": (0.312, 0.866),
        "david winter 1995 calendar": (0.082, 0.870),
        "david winter cottages mug": (0.162, 0.872),
        "a collectors guide to david winter cottages update 1996": (0.236, 0.884),
        "carnival 97 pen": (0.514, 0.878),
        "the gold master village": (0.774, 0.884),
        "carnival 97 badge": (0.422, 0.892),
        "david winter cameo by faith winter": (0.674, 0.894),
    },
}


def main():
    db = json.loads((DATA_DIR / "dwkb.json").read_text(encoding="utf-8"))
    pieces_by_id = {p["id"]: p for p in db["pieces"]}
    OUT_DBG.mkdir(parents=True, exist_ok=True)

    hotspots = {}

    # Kingdom Map (42/42)
    k_entries = []
    for c in db["collections"]:
        xy = KINGDOM_COORDS.get(c["id"])
        if not xy:
            print("MISSING KINGDOM COORD:", c["id"])
            continue
        k_entries.append({
            "id": c["id"],
            "label": c["shortName"],
            "x": round(xy[0], 4),
            "y": round(xy[1], 4),
            "w": 0.08,
            "h": 0.045,
            "source": "curated",
        })
    hotspots["kingdom"] = k_entries
    print(f"kingdom: {len(k_entries)}/{len(db['collections'])} pinned")

    # District Maps (10/10 maps)
    total_dist_pieces = 0
    total_dist_pinned = 0
    for c in db["collections"]:
        if not c["hasMap"]:
            continue
        cmap = DISTRICT_COORDS.get(c["id"], {})
        entries = []
        missing = []
        for pid in c["pieceIds"]:
            total_dist_pieces += 1
            p = pieces_by_id[pid]
            nk = norm(p["name"])
            xy = cmap.get(nk)
            if not xy:
                # Fuzzy key lookup inside curated map for punctuation variants
                for ck, cxy in cmap.items():
                    if ck == nk or ck.replace(" ", "") == nk.replace(" ", ""):
                        xy = cxy
                        break
            if xy:
                entries.append({
                    "id": p["id"],
                    "label": p["name"],
                    "x": round(xy[0], 4),
                    "y": round(xy[1], 4),
                    "w": 0.065,
                    "h": 0.036,
                    "source": "curated",
                })
                total_dist_pinned += 1
            else:
                missing.append((p["name"], nk))
        hotspots[c["id"]] = entries
        print(f"  {c['id']}: {len(entries)}/{len(c['pieceIds'])} pinned" + (f" | MISSING: {missing}" if missing else ""))

    # Save hotspots.json
    out_file = DATA_DIR / "hotspots.json"
    out_file.write_text(json.dumps(hotspots, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nTOTAL district hotspots: {total_dist_pinned}/{total_dist_pieces} saved to {out_file}")

    # Render debug verification overlay for kingdom + british traditions + christmas
    for map_id, rel_img in [("kingdom", db["kingdom"]["mapImage"])] + [
        (c["id"], c["mapImage"]) for c in db["collections"] if c["hasMap"]
    ]:
        im = Image.open(GAME_ROOT / rel_img).convert("RGB")
        w, h = im.size
        draw = ImageDraw.Draw(im)
        for pt in hotspots[map_id]:
            px, py = pt["x"] * w, pt["y"] * h
            draw.ellipse([px - 9, py - 9, px + 9, py + 9], fill=(220, 48, 38), outline=(255, 240, 180), width=3)
        sm = im.resize((min(1280, w), int(h * min(1280, w) / w)), Image.Resampling.LANCZOS)
        sm.save(OUT_DBG / f"{map_id}.jpg", "JPEG", quality=82)
    print(f"Saved verification overlays to {OUT_DBG}")


if __name__ == "__main__":
    main()
