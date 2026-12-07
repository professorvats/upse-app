#!/bin/zsh
# Re-parses every OCR pass and keeps the pass that recovered the most of each paper.
cd "$(dirname "$0")"
for y in 2016 2018 2019 2020 2021 2022 2023 2024 2025 2026; do
  best=0
  for pass in ~/Downloads/upsc-prep/ocr ~/Downloads/upsc-prep/ocr4; do
    [ -d $pass/$y ] || continue
    python3 -I parse_upsc.py $y $pass/$y > /tmp/pick-$y.json 2>/dev/null
    count=$(python3 -c "import json;print(len(json.load(open('/tmp/pick-$y.json'))))" 2>/dev/null || echo 0)
    if [ $count -gt $best ]; then best=$count; cp /tmp/pick-$y.json out/upsc-$y.json; fi
  done
  echo "$y: $best questions"
done
