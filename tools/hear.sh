#!/bin/bash
# hear.sh <audio file> [out.png]  — let a model that cannot hear "look at" a sound. Needs only ffmpeg.
# Writes <out>.png: a labelled spectrogram (time in seconds along the bottom, frequency on a log axis up the side, brighter = louder)
#        <out>.wave.png: the waveform (loudness over time).
# Prints: duration, sample rate, channels, peak dBFS, RMS dBFS, integrated loudness (LUFS), loudness range, clipping count,
#         and a per-second RMS strip so you can see where the sound is busy or silent.
set -euo pipefail
IN="$1"; OUT="${2:-${IN%.*}.png}"
[ -f "$IN" ] || { echo "no such file: $IN" >&2; exit 1; }
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
W=$(python3 -c "print(max(600, min(2400, int(float('$DUR') * 60))))")
WAVE="${OUT%.png}.wave.png"
ffmpeg -v error -y -i "$IN" -lavfi "aformat=channel_layouts=mono,showspectrumpic=s=${W}x480:legend=1:fscale=log:scale=log:stop=16000:gain=2" -frames:v 1 "$OUT"
ffmpeg -v error -y -i "$IN" -lavfi "aformat=channel_layouts=mono,compand=gain=-6,showwavespic=s=${W}x200:colors=white" -frames:v 1 "$WAVE"
INFO=$(ffprobe -v error -select_streams a:0 -show_entries stream=sample_rate,channels -of csv=p=0 "$IN")
ST=$(ffmpeg -v info -i "$IN" -af astats=metadata=0:measure_perchannel=none -f null - 2>&1 | grep -E "Peak level dB|RMS level dB|Number of clipped|Flat factor" | sed 's/^\[.*\] //' | tr '\n' ';')
LU=$(ffmpeg -v info -i "$IN" -af ebur128 -f null - 2>&1 | grep -A12 "Summary" | grep -E " I:| LRA:" | tr -s ' ' | tr '\n' ';')
SEC=$(ffmpeg -v info -i "$IN" -af "aformat=channel_layouts=mono,asetnsamples=n=$(ffprobe -v error -select_streams a:0 -show_entries stream=sample_rate -of csv=p=0 "$IN"),astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level" -f null - 2>&1 | grep -o "RMS_level=[-0-9.inf]*" | cut -d= -f2 | awk '{ v=$1; if (v=="-inf") v=-99; printf "%d ", v }' || true)
echo "file: $IN"
echo "duration: ${DUR}s  rate,channels: $INFO"
echo "levels: $ST"
echo "loudness: $LU"
echo "per-second RMS dBFS: $SEC"
echo "spectrogram: $OUT   waveform: $WAVE"
