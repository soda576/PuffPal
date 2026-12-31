#!/bin/zsh
# 可选的本机 Qwen3-TTS。沿用本机语音的回读校验和快速朗读。
set -euo pipefail
umask 077
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
[[ "$(uname -m)" == arm64 ]] || { echo '仅支持 Apple 芯片的 Mac。'; exit 1; }
command -v uv >/dev/null || { echo '请先安装 uv。'; exit 1; }
root="$HOME/Library/Application Support/PuffPal/本机语音"
dest="$root/自然朗读"
[[ -f "$root/model.int8.onnx" ]] || ./安装本机语音.command
./安装本机朗读.command
mkdir -p "$dest"
[[ -x "$dest/venv/bin/python" ]] || uv venv --python 3.11 "$dest/venv"
uv pip install --python "$dest/venv/bin/python" mlx-audio==0.6.13 mlx==0.33.0 transformers==5.27.1 huggingface-hub==2.8.0
export HF_HUB_DISABLE_XET=1 HF_HUB_DISABLE_IMPLICIT_TOKEN=1
"$dest/venv/bin/hf" download mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit \
  --revision f35faf19b0cc2160865af64ecf0f22f83d335135 --local-dir "$dest/model"
echo '自然朗读已安装。重启新版预览，在设置里打开角色音色和自然语气。'
