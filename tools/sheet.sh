#!/bin/bash
# tools/sheet.sh <name> [times]  -> full-film contact sheet in scratchpad
S=${SHOTS:-/tmp/cha-ride-shots}; mkdir -p $S
N=$1; T=${2:-2,6,10,15,18,22,26,27.5,29,31,35,39,42.5,44.5,47,51,53,56,59,62,66,70,73,77,79.5,81}
rm -rf $S/$N; node tools/shoot.mjs dist/cha-ride.html $S/$N $T --w 960 --h 540 | grep -v "^    at" | cut -c1-900
python3 -c "
from PIL import Image; import glob
fs=sorted(glob.glob('$S/$N/t*.jpg')); W,H=480,270; c=4; r=(len(fs)+c-1)//c
im=Image.new('RGB',(W*c,H*r))
for i,f in enumerate(fs): im.paste(Image.open(f).resize((W,H)),((i%c)*W,(i//c)*H))
im.save('$S/$N.jpg',quality=80)"
