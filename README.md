# Mountain Gen

A browser-based 3D procedural terrain generator built with React and Three.js. Create mountains, rolling hills, and mesa landscapes with real-time parameter tweaking and export to GLB for use in Blender.

**[Live Demo](https://zicore.github.io/mountain-gen/)**

![Mountain Gen](https://img.shields.io/badge/React-19-blue) ![Three.js](https://img.shields.io/badge/Three.js-r183-green)

![Alpine Example](public/alpine_example.jpg)

## Features

- **3 Terrain Presets** — Alpine, Rolling Hills, Mesa
- **Two Noise Layers** — Base shape + detail/erosion with independent frequency, octaves, and strength
- **Island Mode** — Smoothstep coastal falloff, configurable water level, ocean depth, and central peak bias
- **Canyons** — Noise-driven canyon carving with adjustable depth, width, and waviness
- **Biome Coloring** — Procedural texture with snow, rock, grass, sand, and underwater zones
- **GLB Export** — Includes terrain mesh, water plane, biome color texture, and heightmap (as emissive map)
- **Heightmap** — Preview and export as PNG, also embedded in GLB for Blender workflows
- **Logarithmic Sliders** — Precise control over small frequency values
- **Seeded Generation** — Reproducible terrains via seed parameter

## Getting Started

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Blender Workflow

1. Export terrain as `.glb`
2. Import into Blender (File → Import → glTF 2.0)
3. Materials arrive as **Terrain**, **Water** with named textures (**TerrainColor**, **Heightmap**)
4. The heightmap is on the Emission texture slot — reconnect it to a Displacement node as needed

## Related

- [Botanic Gen](https://zicore.github.io/botanic-gen/) — Procedural foliage generator

## License

MIT
