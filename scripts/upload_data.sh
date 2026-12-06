#!/usr/bin/env bash
# 測定データ CSV を S3 データバケットにアップロードし、一覧 (data/index.json) を更新する。
#
# 使い方:
#   ./scripts/upload_data.sh                 # data/*.csv をすべてアップロード
#   ./scripts/upload_data.sh path/to/a.csv   # 指定ファイルのみアップロード
#
# バケット名は terraform output から自動取得します (環境変数 DATA_BUCKET で上書き可)。
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TF_DIR="${ROOT_DIR}/terraform"

if [[ -z "${DATA_BUCKET:-}" ]]; then
  DATA_BUCKET="$(terraform -chdir="${TF_DIR}" output -raw data_bucket_name)"
fi
echo "Upload target: s3://${DATA_BUCKET}/data/"

if [[ $# -gt 0 ]]; then
  files=("$@")
else
  shopt -s nullglob
  files=("${ROOT_DIR}"/data/*.csv)
fi

if [[ ${#files[@]} -eq 0 ]]; then
  echo "アップロードする CSV がありません。" >&2
  exit 1
fi

for f in "${files[@]}"; do
  if [[ "${f}" != *.csv ]]; then
    echo "skip (not csv): ${f}" >&2
    continue
  fi
  aws s3 cp "${f}" "s3://${DATA_BUCKET}/data/$(basename "${f}")" \
    --content-type "text/csv; charset=utf-8"
done

# バケット上の CSV 一覧から index.json を生成してアップロード
tmp="$(mktemp)"
trap 'rm -f "${tmp}"' EXIT
aws s3api list-objects-v2 \
  --bucket "${DATA_BUCKET}" \
  --prefix "data/" \
  --query "Contents[?ends_with(Key, '.csv')].{key: Key, size: Size, lastModified: LastModified}" \
  --output json > "${tmp}"
# 該当なしの場合 CLI は null を返すため空配列に置換
if [[ "$(tr -d '[:space:]' < "${tmp}")" == "null" ]]; then echo "[]" > "${tmp}"; fi

aws s3 cp "${tmp}" "s3://${DATA_BUCKET}/data/index.json" \
  --content-type "application/json" \
  --cache-control "no-cache"

echo "Done. index.json updated."
