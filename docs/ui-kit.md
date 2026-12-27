# UI kit: carved wood, frosted ice, snow

Rendered with the same materials and light (warm, from the top left) as the phone controller. Remake with
`tools/blender/controller_ui.py [name ...]` (`RES=0.5 SAMPLES=20` for a quick preview that writes nothing into the repo).
All pictures are WebP with transparency, drawn at 100 px per unit, meant to be shown at 50-100% of their size.

| File in `public/ui/` | Size | `border-image-slice` (top right bottom left) | Use |
|---|---|---|---|
| `wood_panel.webp` | 960x720 | `96 fill` | Board with a raised frame and dark recessed planks. Light text on it. |
| `ice_panel.webp` | 800x600 | `64 fill` | Frosted sheet. Dark text (`#10294a`) on it. |
| `button_wide.webp` | 640x200 | `74 90 fill` | Wood button. Light text with a dark shadow. |
| `button_wide_active.webp` | 640x200 | `74 90 fill` | The same button when selected: lighter wood, rim of ice. |
| `button_ice.webp` | 640x200 | `74 90 fill` | Ice button. Dark text. |
| `slot.webp` | 400x400 | `100 fill` | Recessed square with an icy rim: item slot, portrait tile. |
| `sign.webp` | 960x260 | `0 150 0 150 fill` | Hanging plank for titles. The plank itself is the area from 34 px to 218 px from the top; the ropes leave at the top. |
| `snow_cap.webp` | 1200x140 | `0 150 0 150 fill` | Strip of snow for a top edge. Lay it over the edge so that about 45% of its height is above it. |
| `logo.webp` | 1400x400 | not sliced | The game's logo. |

```css
.panel { border: 48px solid transparent; border-image: url(ui/wood_panel.webp) 96 fill / 48px; }
.button { border: 26px solid transparent; border-image: url(ui/button_wide.webp) 74 90 fill / 26px 32px; }
.cap { height: 5rem; border: solid transparent; border-width: 0 6rem; border-image: url(ui/snow_cap.webp) 0 150 fill / 0 6rem; }
```

Middle parts are stretched, not repeated: they are even enough for about 2x in either direction.
The wood is neutral and warm: tint with a CSS `filter` or an overlay if a screen needs another tone.

## Phone parts (`public/controller/`)
`stick_base`, `stick_knob` and `btn_<icon>` / `btn_<icon>_down` are pictures of single parts. `<name>_tint.webp` holds two squares
side by side for colouring the inlay and wool cord at run time: left = shading (multiply with the accent colour), right =
highlights (draw on top). See `src/controller/art.ts`.
