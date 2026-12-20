/* Hand-inked Storybook Villager Portraits (SVG) inspired by Storyboard Panel 5 */

export const VILLAGERS = [
  { id: "barnabas", name: "Barnabas the Baker", nameEs: "Barnabé el Panadero" },
  { id: "mabel", name: "Mabel the Florist", nameEs: "Mabel la Florista" },
  { id: "gideon", name: "Gideon the Postmaster", nameEs: "Gedeón el Cartero" },
  { id: "agatha", name: "Agatha the Archivist", nameEs: "Ágata la Archivista" },
  { id: "pip", name: "Pip the Lamplighter", nameEs: "Pip el Farolero" },
  { id: "tobias", name: "Tobias the Tinker", nameEs: "Tobías el Hojalatero" },
];

export function renderVillagerSvg(villagerId = "barnabas") {
  const hairPaths = {
    barnabas: `<path d="M52 54 C48 34, 92 28, 96 54 C91 44, 82 40, 74 44 C66 38, 56 44, 52 54 Z" fill="#3a2c20" stroke="#241910" stroke-width="2.5"/><path d="M55 46 C62 34, 84 34, 92 46" fill="none" stroke="#614833" stroke-width="2"/>`,
    mabel: `<path d="M46 66 C44 36, 98 32, 100 66 C100 76, 94 84, 88 84 C92 70, 92 50, 74 46 C56 46, 54 68, 58 84 C50 82, 46 76, 46 66 Z" fill="#5e3e28" stroke="#241910" stroke-width="2.5"/><circle cx="74" cy="34" r="10" fill="#5e3e28" stroke="#241910" stroke-width="2.5"/>`,
    gideon: `<path d="M45 50 L103 50 L98 36 C88 28, 60 28, 50 36 Z" fill="#3b4d5c" stroke="#241910" stroke-width="2.5"/><path d="M42 52 L106 52" stroke="#241910" stroke-width="3.5" stroke-linecap="round"/><path d="M54 54 C60 44, 88 44, 94 54" fill="none" stroke="#8a745c" stroke-width="2.5"/>`,
    agatha: `<path d="M48 64 C46 36, 100 34, 100 64 C96 52, 86 44, 74 46 C60 44, 52 52, 48 64 Z" fill="#7c7369" stroke="#241910" stroke-width="2.5"/><circle cx="64" cy="64" r="7" fill="none" stroke="#241910" stroke-width="2"/><circle cx="84" cy="64" r="7" fill="none" stroke="#241910" stroke-width="2"/><line x1="71" y1="64" x2="77" y2="64" stroke="#241910" stroke-width="2"/>`,
    pip: `<path d="M46 48 C48 28, 96 26, 98 48 L108 50 L40 52 Z" fill="#4f5841" stroke="#241910" stroke-width="2.5"/><path d="M50 48 C62 42, 86 42, 98 48" fill="none" stroke="#241910" stroke-width="2"/>`,
    tobias: `<path d="M50 56 C46 30, 96 28, 98 56 C92 48, 86 44, 74 46 C62 44, 56 48, 50 56 Z" fill="#4a3728" stroke="#241910" stroke-width="2.5"/><path d="M58 84 C64 98, 84 98, 90 84 C84 90, 64 90, 58 84 Z" fill="#4a3728" stroke="#241910" stroke-width="2"/>`,
  };
  const coatColors = {
    barnabas: "#ece2cb",
    mabel: "#7e9670",
    gideon: "#567085",
    agatha: "#8a5c54",
    pip: "#7a6846",
    tobias: "#6f5946",
  };
  const coat = coatColors[villagerId] || "#d7c9ab";
  const hair = hairPaths[villagerId] || hairPaths.barnabas;

  return `
  <svg viewBox="0 0 148 172" class="villager-svg" aria-hidden="true">
    <!-- Subtle ink crosshatch halo -->
    <ellipse cx="74" cy="158" rx="44" ry="8" fill="rgba(51,36,24,0.14)"/>
    <!-- Tunic / Coat -->
    <path d="M36 160 C38 118, 52 100, 74 98 C96 100, 110 118, 112 160 Z" fill="${coat}" stroke="#241910" stroke-width="2.8" stroke-linejoin="round"/>
    <!-- Coat lapel / ink sketch lines -->
    <path d="M62 100 L74 128 L86 100" fill="#f7f0df" stroke="#241910" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M50 118 L56 156 M98 118 L92 156 M74 128 L74 158" stroke="#241910" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/>
    <!-- Scarf / sash -->
    <path d="M58 98 C68 106, 80 106, 90 98" fill="none" stroke="#8f221e" stroke-width="4" stroke-linecap="round"/>
    <!-- Head & Neck -->
    <path d="M66 86 L66 100 C70 104, 78 104, 82 100 L82 86" fill="#f6ead6" stroke="#241910" stroke-width="2.4"/>
    <ellipse cx="74" cy="64" rx="22" ry="26" fill="#f9efdd" stroke="#241910" stroke-width="2.8"/>
    <!-- Ears -->
    <path d="M52 62 C47 62, 47 72, 53 72" fill="#f6ead6" stroke="#241910" stroke-width="2.2"/>
    <path d="M96 62 C101 62, 101 72, 95 72" fill="#f6ead6" stroke="#241910" stroke-width="2.2"/>
    <!-- Rosy sketch cheeks -->
    <ellipse cx="62" cy="70" rx="4.5" ry="2.5" fill="rgba(184,78,66,0.28)"/>
    <ellipse cx="86" cy="70" rx="4.5" ry="2.5" fill="rgba(184,78,66,0.28)"/>
    <!-- Expressive eyes & brow -->
    <circle cx="65" cy="63" r="2.6" fill="#241910"/>
    <circle cx="83" cy="63" r="2.6" fill="#241910"/>
    <path d="M60 56 Q65 53 70 56 M78 56 Q83 53 88 56" fill="none" stroke="#241910" stroke-width="2" stroke-linecap="round"/>
    <!-- Nose & knowing smile -->
    <path d="M74 63 L72 71 L76 72" fill="none" stroke="#241910" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M67 77 Q74 82 81 76" fill="none" stroke="#241910" stroke-width="2.1" stroke-linecap="round"/>
    <!-- Hair / Hat -->
    ${hair}
    <!-- Thoughtful raised hand gesturing toward speech bubble (like storyboard sketch!) -->
    <path d="M96 132 C108 118, 114 98, 106 84 C103 79, 98 81, 98 88 L95 104" fill="#f9efdd" stroke="#241910" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M100 84 C104 74, 110 74, 111 82" fill="none" stroke="#241910" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

export function pickVillager(seedStr = "") {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
  return VILLAGERS[h % VILLAGERS.length];
}
