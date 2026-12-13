#!/bin/bash
# tools/studio.sh <name> <assets,comma> <t> <cam1> [cam2...]  -> scratch sheet of studio renders
S=${SHOTS:-/tmp/cha-ride-shots}; mkdir -p $S
N=$1; A=$2; T=$3; shift 3; rm -rf $S/st_$N; i=0
for v in "$@"; do node tools/shoot.mjs dist/studio-${STU:-bird}.html $S/st_$N/$i 0 --query "studio=$A&capture&t=$T&cam=$v${EXTRA}" | grep -i "error\|fail\|exce" | cut -c1-600; i=$((i+1)); done
python3 -c "
from PIL import Image; import glob
fs=sorted(glob.glob('$S/st_$N/*/t*.jpg')); W,H=640,360; c=2; r=(len(fs)+1)//2
im=Image.new('RGB',(W*c,H*r))
for i,f in enumerate(fs): im.paste(Image.open(f).resize((W,H)),((i%c)*W,(i//c)*H))
im.save('$S/$N.jpg',quality=85)"
