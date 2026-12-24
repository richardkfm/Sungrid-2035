#!/bin/sh
# Rebuild one country's web model: ./export.sh nl|it|fr
# Needs Python with `pip install -r requirements.txt`. Results land in ./out (or $OUT).
set -eu
cd "$(dirname "$0")"
country=$1
export OUT="${OUT:-$PWD/out}"
mkdir -p "$OUT"
"${PYTHON:-python3}" scene.py "$country" export 0 0
npx --yes @gltf-transform/cli@4 quantize "$OUT/${country}_raw.glb" "$OUT/$country.glb"
rm "$OUT/${country}_raw.glb"
