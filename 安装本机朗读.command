#!/bin/zsh
# 可选的 Kokoro 中文朗读。模型和许可证保留在本机，不进入发布包。
set -euo pipefail
umask 077
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
node -e "if (!process.getBuiltinModule) {console.error('请使用 Node.js 22.3 或更高版本');process.exit(1)}"
dest="$HOME/Library/Application Support/PuffPal/本机语音"
model=kokoro-multi-lang-v1_1
mkdir -p "$dest"
if [[ ! -f "$dest/node_modules/sherpa-onnx-node/package.json" ]]; then
  npm install --prefix "$dest" --ignore-scripts --save-exact --no-fund --no-audit sherpa-onnx-node@2.0.4
fi
if [[ ! -d "$dest/$model" ]]; then
  work=$(mktemp -d "$dest/voice.XXXXXXXX")
  trap 'rm -rf "$work"' EXIT
  cd "$work"
  curl --fail --location --retry 2 "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$model.tar.bz2" -o model.tar.bz2
  shasum -a 256 -c <<'CHECK'
6875844c082121da6e448dcb1e7f22f579042589e48611907a7d4913e88bed62  model.tar.bz2
CHECK
  tar -xjf model.tar.bz2 "$model"
  mv "$model" "$dest/"
fi
echo '本机朗读已安装。重启“启动新版预览”后，在伙伴的性格面板中试听。'
