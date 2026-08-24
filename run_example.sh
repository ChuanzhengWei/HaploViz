#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if command -v python3 >/dev/null 2>&1; then
  HAPLOVIZ_PYTHON=python3
elif command -v python >/dev/null 2>&1; then
  HAPLOVIZ_PYTHON=python
else
  echo "HaploViz requires Python 3.10 or newer." >&2
  exit 1
fi

"$HAPLOVIZ_PYTHON" HaploViz.py \
  --vcf test_data/sobic_sh1/Sobic.001G152901.with_synthetic_indels.vcf.gz \
  --groups test_data/sobic_sh1/sample_groups.tsv \
  --sites test_data/sobic_sh1/selected_sites.tsv \
  --cds test_data/sobic_sh1/cds_regions.bed \
  --config test_data/sobic_sh1/default_config.json \
  --output example_output \
  --prefix Sobic.001G152901
