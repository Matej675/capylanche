#!/bin/sh
# usage: tools/map.sh peak  -> writes map.png in the scratch folder
S=/tmp/claude-0/s/516623735224/scratchpad
npx tsx tools/map.ts "$1" "$S/map.svg" && $S/bvenv/bin/python -c "import cairosvg;cairosvg.svg2png(url='$S/map.svg',write_to='$S/map.png',output_width=2000)"
