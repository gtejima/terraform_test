#!/usr/bin/env bash
# frontend/ と data/*.csv をローカルで配信し、AWS にデプロイせずに画面を確認する。
#
# 使い方:
#   ./scripts/preview_local.sh          # http://127.0.0.1:8765/
#   PORT=9000 ./scripts/preview_local.sh
# 停止は Ctrl+C
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-8765}"
PYTHON="${ROOT_DIR}/.venv/bin/python"
if [[ ! -x "${PYTHON}" ]]; then
  echo "${PYTHON} が見つかりません。先に python3.15 -m venv .venv を実行してください。" >&2
  exit 1
fi
WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT

# CloudFront と同じ構成 (/ にフロントエンド、/data/ に CSV と index.json) を再現する
ln -s "${ROOT_DIR}"/frontend/* "${WORK}/"
mkdir "${WORK}/data"

"${PYTHON}" - "${ROOT_DIR}/data" "${WORK}/data" <<'EOF'
import json, os, sys
src, dst = sys.argv[1], sys.argv[2]
files = sorted(f for f in os.listdir(src) if f.endswith(".csv"))
for f in files:
    os.symlink(os.path.join(src, f), os.path.join(dst, f))
with open(os.path.join(dst, "index.json"), "w") as fp:
    json.dump([{"key": "data/" + f} for f in files], fp)
EOF

echo "Preview: http://127.0.0.1:${PORT}/  (Ctrl+C で停止)"
cd "${WORK}"
"${PYTHON}" -m http.server "${PORT}" --bind 127.0.0.1
