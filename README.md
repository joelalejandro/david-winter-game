# David Winter's Cottage Quest

An interactive 2.5D living cartography web game for exploring, researching, and collecting all **607 David Winter Cottages** across **42 collections**, built with **zero build step** (vanilla HTML5, CSS3, ES Modules, and vendored Three.js) ready to host directly on **GitHub Pages**.

## Highlights

- **Living Title Screen (3D Kingdom Flyover Video)**: Pre-rendered seamless 19-second 3D diorama flyover (`assets/video/kingdom-flyover.mp4`, 1280×720 H.264 24fps) across four regions of the **Kingdom Map** (Walled City & Aqueduct, Mystical Castles & Christmas Peaks, The Shires & Ramparts, and Autumn Woods & Twilight Harbor), paired with a live **Canet d'en Berenguer** weather/time atmospheric veil (Open-Meteo with manual preview overrides in Settings), golden gothic title, and winter/Christmas toggleable controls.
- **2.5D Living Maps (Three.js + GLSL)**:
  - Interactive **Kingdom Map** (42 clickable districts) and **37 detailed District Maps** (573 pinned pieces with 100% curated coordinate coverage).
  - Displaced terrain relief mesh using RGB FX masks (`R` height, `G` water, `B` village lights/windows).
  - **Astronomical Day/Night & Weather Shaders**: Season-aware sunrise/sunset arcs (`dawn`, `morning`, `day`, `golden`, `dusk`, `twilight`, `night`), relief normal mapping with 4-step directional sun cast shadows, hybrid **real-phase projected nocturnal moonlight** (broad viewport sweep + subtle cursor halo with 75%–100% lunar visibility floor and calm water damping), animated water ripples with raindrop rings & night starlight reflections, 5-tap warm flickering village lantern halos, drifting cloud shadows, valley mist/fog, rain wetness sheen, storm sheet-lightning, chimney smoke plumes, biome particles, falling rain streaks, and gliding birds.
- **Unmapped Districts (Cartographer's Folio)**: All 5 collections without an illustrated `Map.jpg` yet open as a rich parchment Folio so every single piece (607/607) is explorable and collectable from day one.
- **Parchment Piece Sheet**: Archival metadata in calligraphic styling, photo + Mould Variations gallery (for all 43 restyled pieces), and the four action plaques: **Research**, **Collect**, **Clues**, and **Rumors**.
- **Villager Rumors & Cloud of Thought**: Storyboard-inspired illustrated villagers share rumors for marketplaces (Etsy, eBay, Amazon, Ruby Lane, WorthPoint, Todocolección, Google Shopping) with optional live search API support (Serper.dev or Google CSE) in Settings. Click **Verify** to inspect a synchronized floating window inside the **Cloud of Thought**, then confirm **This is true** (saved to *Clues*) or **Nah, it's not there** (archived as *Gossip*).
- **Collection Records & Persistence**: Seal pieces with a crimson wax stamp, record acquisition date, price paid, condition, mould variant, box/COA, and personal notes. Automatically saved in `localStorage` with **Export / Import JSON backup**.
- **Game Modes (Adventure & Free)**: Choose on first **BEGIN** (and switch freely anytime in Settings without losing progress in either profile). **Adventure** starts in a random quarter of *The Main Collection* with the rest of the realm under living volumetric GLSL Fog-of-War; earn XP from pieces, rumors, clues, achievements, and 100% completions to gain Cartographer's Keys and clear adjacent quarters/districts (including the 5 Folios) with a 1.5 s radial reveal wave. **Free Mode** unlocks all 42 districts and 607 pieces from the start.
- **Extras**: Bilingual **EN / ES** toggle, global **Collector's Ledger** search/filter across all 607 pieces, **Ranks & 18 Badges** (14 shared + 4 Adventure-exclusive), and a procedural **Web Audio** soundscape with mute toggle.

## Deploying on GitHub Pages

1. Push the repository to GitHub (`main` branch).
2. In **Settings → Pages**, set **Source** to **Deploy from a branch** → `main` / `/ (root)`.
3. No build step or Actions workflow is required (`.nojekyll` is already included).

## Running Locally

```bash
python3 -m http.server 8765
```

Then open `http://localhost:8765` in a browser.

## Re-syncing from DWKB

If you update `joelalejandro/david-winter` (DWKB), regenerate `data/dwkb.json`, optimized maps/FX masks, photos, and cottage sketches with:

```bash
/usr/bin/python3 tools/sync-dwkb.py /path/to/david-winter
/usr/bin/python3 tools/apply-curated-hotspots.py
```

## Credits

- Icons bundled locally in `js/icons.js` from [game-icons.net](https://game-icons.net/) (CC BY 3.0).
- Procedural title screen inspired by [tiny-house-generator](https://github.com/mxpf/tiny-house-generator), [procedural-clouds-threejs](https://github.com/CK42BB/procedural-clouds-threejs), [procedural-grass-threejs](https://github.com/CK42BB/procedural-grass-threejs), and [procedural-stars-threejs](https://github.com/CK42BB/procedural-stars-threejs).
