"""One local MLX model, one line of input and raw float32 audio per turn."""
import base64
import fcntl
import json
import sys
from pathlib import Path

# Keep stdout exclusively for the pipe, including during model initialization.
pipe = sys.stdout
sys.stdout = sys.stderr
root = Path(sys.argv[1])
lock = (root / "voice.lock").open("a")
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

import mlx.core as mx
import numpy as np
from mlx_audio.tts.utils import load_model

mx.set_cache_limit(96 * 1024**2)
mx.set_memory_limit(3800 * 1024**2)
model = load_model(root / "model")
voices = {
    "duoduo": ("Vivian", "轻快、俏皮，笑着说。", "放轻声音，年轻柔和，心疼朋友。"),
    "jiejie": ("Serena", "温柔亲切的姐姐。", "像在照顾妹妹，说话温柔自然。"),
    "juanjuan": ("Dylan", "干脆利落，语速略快。", "踏实诚恳，简短亲切。"),
    "diandian": ("Vivian", "语气柔软，像在分享小秘密。", "小声关心朋友，柔和自然。"),
    "taitai": ("Uncle_Fu", "男中音，踏实平静。", "声音平稳，耐心、从容。"),
    "gege": ("Dylan", "语调诙谐，带笑意。", "收起玩笑，直爽，语气关切。"),
    "lulu": ("Serena", "音量轻一点，柔和安静。", "安静轻柔，轻声安慰。"),
    "jingjing": ("Vivian", "清晰冷静的女声，简洁明快。", "平静、温和，语气真诚。"),
    "anan": ("Dylan", "低沉温厚的青年男声。", "沉稳，声音低而温暖。"),
    "yangyang": ("Vivian", "充满朝气，热情有活力。", "像队友一样坚定地安慰朋友。"),
    "didi": ("Vivian", "年轻女声，轻盈好奇。", "轻轻说话，真诚关心朋友。"),
    "wanwan": ("Serena", "有一点惆怅，非常自然。", "有点心疼，语气舒缓。"),
}


def speak(role, text, soft):
    speaker, normal, quiet = voices[role]
    style = ('普通话，自然交谈，' + quiet) if soft else ('普通话，语速偏快，口语化。' + normal)
    mx.random.seed(24 if role == "duoduo" else 21)
    chunks = model.generate_custom_voice(
        text=text, speaker=speaker, language="chinese",
        instruct=style,
        max_tokens=50 + len(text) * 5, temperature=.6, top_p=1.0, top_k=50,
        repetition_penalty=1.05, stream=True, streaming_interval=.96,
    )
    samples = np.concatenate([np.asarray(c.audio).flatten() for c in chunks])
    # Keep breaths but trim excess silence between phrases in 20 ms frames.
    frames = samples.reshape(-1, 480)
    quiet = np.max(np.abs(frames), axis=1) < .014
    keep = np.ones(len(quiet), bool)
    for start, end in np.flatnonzero(np.diff(np.r_[0, quiet, 0])).reshape(-1, 2):
        if end - start > 14:
            keep[start + 7:end - 7] = False
    return np.pad(frames[keep].flatten(), (0, 3600)).astype("<f4")


for line in sys.stdin:
    request = json.loads(line)
    audio = speak(request["role"], request["text"], request["soft"])
    print(base64.b64encode(audio).decode("ascii"), file=pipe, flush=True)
    mx.clear_cache()
