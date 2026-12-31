#!/bin/zsh
# 可选。存放在应用支持目录，独立于聊天数据库和打包产物。
set -euo pipefail
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
node -e "if (!process.getBuiltinModule) {console.error('请使用 Node.js 22.3 或更高版本');process.exit(1)}"
dest="$HOME/Library/Application Support/PuffPal/本机语音"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
model=sherpa-onnx-paraformer-zh-small-2024-03-09
curl --fail --location --retry 2 "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$model.tar.bz2" -o model.tar.bz2
tar -xjf model.tar.bz2 --strip-components=1 "$model/model.int8.onnx" "$model/tokens.txt"
shasum -a 256 -c <<'CHECK'
3ef6c19369b912f7caf3cef8e545c5ccd1a33d9d7ec792a46668dc41c4b229ec  model.int8.onnx
4b2d964e18b9cf139b473003b6698fb2ed9a2a5ec55b93daa677b28f578897aa  tokens.txt
CHECK
mkdir -p "$dest"
npm install --prefix "$dest" --ignore-scripts --save-exact --no-fund --no-audit sherpa-onnx-node@2.0.4
cp model.int8.onnx tokens.txt "$dest/"
echo '本机语音组件已安装。用“启动新版预览”打开，点击麦克风开始说话。'
