# Sage & Walnut Modern Bedroom — Interactive 3D ArchViz

> **Live Interactive Demo:** https://sage-walnut-bedroom.vercel.app

An interactive, photorealistic 3D architectural visualization (ArchViz) bedroom experience built with modular **Three.js** ES modules — featuring real-time planar marble floor reflections (`Reflector`), progressive Screen-Space Ambient Occlusion (`SSAOPass`), subtle photographic bloom (`UnrealBloomPass`), AgX tone mapping, sculpted cloth folds, 3D curved botanical leaves, a built-in 26-second Cinematic Architectural Film Tour (`F`), and multi-mode desktop + mobile navigation.

## Features

- **Multiple Camera Presets & Cinematic Film Tour:**
  - **Eye-Level View:** Full room perspective showcasing the recessed cove ceiling tray, sage-green medallion & black 3-blade ceiling fan, warm bedside lamps, and marble floor reflections.
  - **Top-Down Cutaway View:** Bird's-eye architectural view revealing the complete floor plan, study zone, bed, wardrobe, and outdoor branched window trees.
  - **Study Desk Close-Up:** Detailed look at the walnut study desk, architect lamp, tablet, open sketchbook, calendar pinboard, floating shelves, and trailing ivy.
  - **First-Person Walk Mode (`V`):** Walk freely inside the room (`WASD` / on-screen touch pad on mobile), jump (`Space`), and interact with objects (`E` / tap).
  - **Cinematic Film Mode (`F`):** Built-in 26-second 5-act architectural tour with smooth Hermite/Catmull-Rom camera dollies, rack pans, toggleable 2.39:1 letterbox bars, chapter titles, and deterministic `window.__BEDROOM_FILM__.seekTo(t)` API.
- **Photorealistic Real-Time Rendering:**
  - Real-time `1024x1024` `Reflector` glossy cream marble floor with dark forest-green border inlay and normal/roughness maps.
  - Progressive 4x MSAA post-processing (`SSAOPass` + `UnrealBloomPass` + subtle vignette) that kicks in automatically when the camera settles, keeping orbiting/walking smooth at 60 FPS with zero idle GPU drain.
  - Baked IES ceiling downlight wall washes, warm amber bookcase niches, linen gradient lampshades, 3-part beveled books, articulated architect desk lamp, and `InstancedMesh` outdoor foliage casting dappled leaf shadows.
- **Interactive Controls (`C`):**
  - Toggle ceiling fan spin, bedside lamps, and study desk lamp.
  - Switch between **Warm Architectural**, **Bright Day**, and **Cozy Night** lighting presets.

## Tech Stack

- **Three.js** (`OrbitControls`, `RoundedBoxGeometry`, `Reflector`, `SSAOPass`, `UnrealBloomPass`, `ShaderPass`, `OutputPass`)
- **Vanilla HTML5 / CSS3 / Modular ES Modules** (`textures.js`, `helpers.js`, `room-bed.js`, `desk-props.js`, `film.js`, `app.js` — zero build-step required)

## Controls

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| Rotate / Look | Left-click + Drag | 1-finger Drag |
| Zoom | Mouse Scroll | 2-finger Pinch |
| Walk Mode | `V` then `WASD` + `Space` | Tap `Walk (V)` + On-screen Touch Pad |
| Cinematic Film | `F` or `Play Film (F)` (`Esc` to stop) | Tap `Play Film (F)` |
| Interact | Click lamp/fan/chair or `E` | Tap lamp/fan/chair |
| Lighting & Fan | `C` or `Controls` button | Tap `Controls` |
