# Credits: phone controller, UI textures, logo

| Asset | Used for | Author | Licence | Source |
|---|---|---|---|---|
| Coated Pine (texture scan) | all warm wood: joystick, buttons, panels, sign, logo board | Charlotte Baglioni, Rico Cilliers (Poly Haven) | CC0 | https://polyhaven.com/a/coated_pine |
| Dark Wooden Planks (texture scan) | night-blue planks behind the controls | Amal Kumar (Poly Haven) | CC0 | https://polyhaven.com/a/dark_wooden_planks |
| Rammetto One (font) | letter shapes of the logo | Vernon Adams | SIL Open Font License 1.1 | https://github.com/google/fonts/tree/main/ofl/rammettoone |
| qrcode-generator (code) | QR code on the tablet | Kazuhiko Arase | MIT | https://github.com/kazuhikoarase/qrcode-generator |

Everything else (ice, snow, wool, icons, shapes, stand-in item pictures) was made for this game: modelled and rendered with
Blender by `tools/blender/controller_kit.py`, `controller_parts.py` and `controller_ui.py`.

Pairing uses the free public PeerJS signalling server (0.peerjs.com) to introduce the two devices, and public STUN servers
from Google and Cloudflare. After that, phone and tablet talk directly to each other.
