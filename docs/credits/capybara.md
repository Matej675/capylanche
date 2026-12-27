# Credits: capybaras, hats and scarves

No third-party assets are shipped. Body, rig, fur, textures, hats, scarves and animation were made for this game, generated
by the scripts below.

| Files | Made by |
|---|---|
| `public/models/capybara/capybara.glb` | `tools/blender/capy_sculpt.py`, `capy_rig.py`, `capy_build.py`, `capy_glb.py` |
| `public/models/capybara/outfit.glb` | `tools/blender/capy_outfit.py` |
| `public/textures/capybara/fur, normal, region, marks, skin (.webp)` | `tools/blender/capy_bake.py` |
| `public/textures/capybara/knit, knit_n, details (.webp)` | `tools/blender/capy_knit.py` |
| all movement | written in code in `src/render/capybara/` |

Photos of capybaras on iNaturalist (CC0 and CC BY) were looked at to get the proportions right. No photo, or part of one, is
in the game or in its textures.

Tools used while building, not shipped: Blender, NumPy, SciPy, Pillow, scikit-image, xatlas.
