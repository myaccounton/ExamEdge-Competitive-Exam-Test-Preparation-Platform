#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Keep Python, packages and models inside the deployed service directory.
work=$(mktemp -d)
trap 'rm -f "$work/uv.tar.gz" "$work/uv" "$work/requirements.txt"; rmdir "$work"' EXIT
curl --fail --silent --show-error --location --retry 3 https://github.com/astral-sh/uv/releases/download/0.8.22/uv-x86_64-unknown-linux-gnu.tar.gz -o "$work/uv.tar.gz"
echo "741ff1f5742c5a4a25d2f829e8395355e43f7a5ae2ebc6368e9ae2df0efb69cf  $work/uv.tar.gz" | sha256sum -c -
tar xzf "$work/uv.tar.gz" -C "$work" --strip-components=1 uv-x86_64-unknown-linux-gnu/uv
unset UV_NO_MANAGED_PYTHON UV_PYTHON_PREFERENCE UV_PYTHON UV_NO_PYTHON_DOWNLOADS UV_PYTHON_DOWNLOADS UV_SYSTEM_PYTHON VIRTUAL_ENV
export UV_PYTHON_INSTALL_DIR="$PWD/.ml-python" UV_LINK_MODE=copy
"$work/uv" venv --managed-python --python 3.12 --clear .ml-venv
sed 's/^xgboost>/xgboost-cpu>/' ../ml/requirements.txt > "$work/requirements.txt"
"$work/uv" pip install --python .ml-venv/bin/python -r "$work/requirements.txt"
rm -f "$work/requirements.txt"
mkdir -p .ml-app
cp ../ml/{service,data,train}.py .ml-app/
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
.ml-venv/bin/python .ml-app/train.py --synthetic
