#!/bin/zsh
# 独立的本机演示库，与日常聊天和录屏环境分开。
set -e
umask 077
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export XINLIN_DATA_DIR="$HOME/Library/Application Support/PuffPal/造型预览"
export DUODUO_MULTI_VISITOR=0 DUODUO_LLM_API_KEY='' NEXT_TELEMETRY_DISABLED=1
export XINLIN_ASR_DIR="$HOME/Library/Application Support/PuffPal/本机语音"
export XINLIN_TTS_DIR="$XINLIN_ASR_DIR/kokoro-multi-lang-v1_1"
export PUFFPAL_VOICE_DIR="$XINLIN_ASR_DIR/自然朗读"
export PUFFPAL_VOICE_WORKER="$PWD/scripts/voice.py"
export HOSTNAME=127.0.0.1 PORT=3769
if /usr/sbin/lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null; then
  echo "本机 $PORT 端口已占用。如果 PuffPal 已经启动，可直接访问 http://127.0.0.1:$PORT/"
  exit 0
fi
if [[ ! -f .next/standalone/server.js || ! -f .next/BUILD_ID ]] ||
   [[ -n "$(find src next.config.mjs package-lock.json -type f -newer .next/BUILD_ID -print -quit)" ]]; then
  npm run build
fi
mkdir -p .next/standalone/.next/static .next/standalone/public
rsync -a .next/static/ .next/standalone/.next/static/
rsync -a public/ .next/standalone/public/
echo "PuffPal 本机预览  http://127.0.0.1:$PORT/"
echo '按 Control + C 可关闭预览。'
exec node .next/standalone/server.js
