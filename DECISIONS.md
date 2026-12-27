# DECISIONS

Choices made without asking, newest at the bottom.

- **Blender 5.3.1 through the `bpy` Python package** (in the scratch folder, not in the repo) for all custom models. Scripts live in `tools/blender/`.
- **Kenney.nl refuses automated downloads**, so it is not used. See `BLOCKED.md`.
- **PeerJS** for WebRTC pairing, the same approach as the owner's Mario project (ideas reused, repo untouched).
- **Shared simulation core**: all race logic (`src/sim`) has no Three.js or DOM dependency, so the same code runs in the browser and in fast Node simulations.
