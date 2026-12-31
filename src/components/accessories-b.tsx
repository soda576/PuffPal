'use client';

// 苔苔 / 格格 / 噜噜 三只宠物的专属配饰：形状贴合各自的轮廓与主题，坐标直接使用各自 360×360 画布。

type AccessoryKind = 'hat' | 'glasses' | 'face';

/* ---------------- 通用小工具 ---------------- */

function starPath(cx: number, cy: number, R: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r : R;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return `M${pts.join(' L')}Z`;
}

/** 五瓣小花的整朵轮廓，一朵花只占一个路径节点。 */
function blossomPath(cx: number, cy: number, r: number): string {
  const n = 5;
  const inner = r * 0.46;
  const at = (a: number, rad: number) => `${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`;
  let d = `M${at(-Math.PI / 2, inner)}`;
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + (Math.PI * 2 * i) / n;
    d += ` Q${at(a0 + Math.PI / n, r)} ${at(a0 + (Math.PI * 2) / n, inner)}`;
  }
  return `${d}Z`;
}

const num = (value: string) => Number(/-(\d+)$/.exec(value)?.[1] || 0);

/* ================= 苔苔 taitai：鼠尾草绿苔石，苔藓在左上，脸偏右（眼 185/251,220） ================= */

const TC = {
  stone: '#b9c79a',
  stoneDeep: '#c9d3a5',
  moss: '#6f8a4f',
  mossDeep: '#5d7c46',
  dark: '#4a5f3a',
  dew: '#8fb8d8',
  shroom: '#d9b48a',
  shroomDeep: '#c98a6a',
  cream: '#f7f3e8',
  clip: '#8a9a6a',
};

/* ---- 苔苔八种真实表情的实测脸位（360×360 素材坐标，源像素）----
 * 由 clean/taitai-{normal,happy,thinking,quiet,sleepy,worried,shy,shook}.png
 * 的暗色笔画连通域逐张重新测量：左/右眼中心取眼形重心，closed 表示原图已是闭眼弧线。
 * feature 为双眼 + 眉毛 + 嘴（开心含红色笑嘴）的合并包围盒；blink 为合眼补色与弧度参数。
 * 说明：happy / quiet 的整张脸明显向左下移，不能沿用倾听的固定坐标。 */
export type TaitaiExpr = 'normal' | 'happy' | 'thinking' | 'quiet' | 'sleepy' | 'worried' | 'shy' | 'shook';
type EyeBlink = { x: number; y: number; rx: number; ry: number; color: string };
type TaitaiFaceSpec = {
  l: { x: number; y: number };
  r: { x: number; y: number };
  closed: boolean;
  feature: [number, number, number, number];
  blink: [EyeBlink, EyeBlink] | null;
};
export const TAITAI_FACE: Record<TaitaiExpr, TaitaiFaceSpec> = {
  normal: {
    l: { x: 186.4, y: 225.5 }, r: { x: 249.3, y: 214.8 }, closed: false, feature: [178, 201, 258, 262],
    blink: [{ x: 187, y: 226, rx: 12, ry: 17, color: '#c7d08e' }, { x: 249.5, y: 215, rx: 12, ry: 17, color: '#c4ce8c' }],
  },
  happy: {
    l: { x: 156.8, y: 235.4 }, r: { x: 230.9, y: 223.5 }, closed: true, feature: [141, 215, 250, 289], blink: null,
  },
  thinking: {
    l: { x: 188.5, y: 237.1 }, r: { x: 256.8, y: 223.5 }, closed: false, feature: [161, 201, 266, 278],
    blink: [{ x: 188.5, y: 237.5, rx: 12.5, ry: 17, color: '#c3cc89' }, { x: 257, y: 224, rx: 12, ry: 17, color: '#c2cc88' }],
  },
  quiet: {
    l: { x: 157.2, y: 249.8 }, r: { x: 237.6, y: 236.2 }, closed: true, feature: [135, 222, 258, 275], blink: null,
  },
  sleepy: {
    l: { x: 186.1, y: 227.7 }, r: { x: 248.9, y: 217.0 }, closed: false, feature: [173, 192, 263, 258],
    blink: [{ x: 186.5, y: 229.5, rx: 16, ry: 10, color: '#c5ce8c' }, { x: 249, y: 219, rx: 16, ry: 10, color: '#c3cc8a' }],
  },
  worried: {
    l: { x: 186.0, y: 225.1 }, r: { x: 248.9, y: 214.4 }, closed: false, feature: [173, 184, 263, 256],
    blink: [{ x: 186.5, y: 225.5, rx: 11.5, ry: 16.5, color: '#c6cf8d' }, { x: 249, y: 215, rx: 11.5, ry: 16, color: '#c4cd8b' }],
  },
  shy: {
    l: { x: 186.1, y: 227.1 }, r: { x: 248.9, y: 216.6 }, closed: false, feature: [174, 207, 262, 259],
    blink: [{ x: 186.5, y: 228.5, rx: 14.5, ry: 13.5, color: '#c5ce8c' }, { x: 249.5, y: 218, rx: 14.5, ry: 13.5, color: '#c3cc8a' }],
  },
  shook: {
    l: { x: 186.0, y: 224.2 }, r: { x: 249.0, y: 214.0 }, closed: false, feature: [173, 183, 263, 263],
    blink: [{ x: 186.5, y: 224.5, rx: 12, ry: 18, color: '#c7cf8d' }, { x: 249.5, y: 214.5, rx: 12, ry: 17.5, color: '#c4cd8b' }],
  },
};

export function taitaiFaceSpec(expr?: string | null): TaitaiFaceSpec {
  return TAITAI_FACE[(expr || 'normal') as TaitaiExpr] || TAITAI_FACE.normal;
}

/** 每副眼镜原画左右镜片光学中心与镜距（原始 SVG 坐标）。半框按原画保留 +2 的低位设计中心。 */
const TT_GLASS_BASE: Record<number, { l: [number, number]; r: [number, number] }> = {
  1: { l: [185, 220], r: [251, 220] },
  2: { l: [185, 220], r: [251, 220] },
  3: { l: [185, 220], r: [251, 220] },
  4: { l: [185, 222], r: [251, 222] },
  5: { l: [186, 222], r: [249, 220] },
  6: { l: [186, 221], r: [249, 219] },
};

/**
 * 逐表情、逐副眼镜的微调表（源像素）：dy 为最终画布竖直偏移（全框 |dy|≤4 满足光学中心偏差阈值），
 * rxg/ryg 为镜片宽/高的局部缩放（仅局部修框，不移动镜片中心）。
 * 取值依据：担心/吃惊的高挑眉、思考的长斜眉、困倦的低垂眼睑需要更高的透明镜片空间，
 * 使镜框/藤蔓不再压眉或切眼；开心/安静/倾听/害羞保留标准圆/方比例。
 * 说明：不习惯用负 dy 压低镜片时也不改变镜心 x；半框 n4 在担心的低位由 ryg 拉高避让眉毛。
 */
const TT_GLASS_FIT: Record<TaitaiExpr, Record<number, [number, number, number]>> = {
  normal: { 1: [0, 1, 1], 2: [0, 1, 1], 3: [0, 1, 1], 4: [0, 1, 1], 5: [0, 1, 1], 6: [0, 1, 1] },
  happy: { 1: [0, 1, 1], 2: [0, 1, 1], 3: [0, 1, 1], 4: [0, 1, 1], 5: [0, 1, 1], 6: [0, 1, 1] },
  quiet: { 1: [0, 1, 1], 2: [0, 1, 1], 3: [0, 1, 1], 4: [0, 1, 1], 5: [0, 1, 1], 6: [0, 1, 1] },
  shy: { 1: [0, 1, 1], 2: [0, 1, 1], 3: [0, 1, 1], 4: [0, 1, 1], 5: [0, 1, 1], 6: [0, 1, 1] },
  thinking: { 1: [3.5, 1, 0.8], 2: [0, 1, 1], 3: [1.5, 1, 0.8], 4: [3.5, 0.98, 0.8], 5: [4, 0.85, 0.8], 6: [4, 0.85, 0.8] },
  sleepy: { 1: [0, 1, 1.12], 2: [2.5, 0.99, 0.8], 3: [0, 0.99, 1.4], 4: [0, 1, 1.12], 5: [0, 0.99, 1.08], 6: [-0.5, 0.97, 1.0] },
  worried: { 1: [0, 1, 1.4], 2: [-1, 1, 1.48], 3: [-1, 1, 1.5], 4: [0, 1, 1.4], 5: [-1, 1, 1.3], 6: [-1, 0.97, 1.25] },
  shook: { 1: [-0.5, 0.99, 1.4], 2: [3, 0.99, 1], 3: [2, 0.99, 1], 4: [0, 0.99, 1.44], 5: [-1, 0.99, 1.32], 6: [-1, 0.99, 1.24] },
};
function taitaiGlassesFit(n: number, expr?: string): [number, number, number] {
  const e = ((expr || 'normal') as TaitaiExpr) in TAITAI_FACE ? (expr as TaitaiExpr) : 'normal';
  return TT_GLASS_FIT[e][n] || [0, 1, 1];
}
/** 将眼镜原画的两镜片中心精确对齐到当前表情实测双眼中心：平移+旋转+缩放，并叠加该表情的局部修框与竖直微调。 */
function taitaiGlassesTransform(n: number, expr?: string): string {
  if (!expr) return '';
  const f = taitaiFaceSpec(expr);
  const b = TT_GLASS_BASE[n];
  if (!b) return '';
  const [dy] = taitaiGlassesFit(n, expr);
  const bx = b.r[0] - b.l[0]; const by = b.r[1] - b.l[1];
  const tx = f.r.x - f.l.x; const ty = f.r.y - f.l.y;
  const s = Math.hypot(tx, ty) / Math.hypot(bx, by);
  const deg = ((Math.atan2(ty, tx) - Math.atan2(by, bx)) * 180) / Math.PI;
  return `translate(0 ${dy}) translate(${f.l.x} ${f.l.y}) rotate(${deg.toFixed(2)}) scale(${s.toFixed(4)}) translate(${-b.l[0]} ${-b.l[1]})`;
}

/** 六件脸饰原始有效图形包围盒（来自实际 SVG getBBox，用于按表情重定位）。 */
const TT_FACE_RAW: Record<number, { cx: number; cy: number; w: number; h: number }> = {
  1: { cx: 300.0, cy: 239.05, w: 41.6, h: 52.1 },
  2: { cx: 299.0, cy: 228.5, w: 46.0, h: 51.0 },
  3: { cx: 296.0, cy: 240.0, w: 68.0, h: 60.6 },
  4: { cx: 298.5, cy: 241.0, w: 37.0, h: 42.0 },
  5: { cx: 299.65, cy: 243.0, w: 37.9, h: 37.0 },
  6: { cx: 288.0, cy: 242.0, w: 24.0, h: 44.0 },
};
/** 小幅等比缩小倍率（保持清晰可辨）；先平移再缩放。 */
const TT_FACE_SCALE: Record<number, number> = { 1: 0.9, 2: 0.88, 3: 0.8, 4: 0.94, 5: 0.92, 6: 0.95 };

/** 脸贴按表情锚到画面左侧外脸颊：位于左叶下缘之下、眼镜/眼眉/嘴之外；开心和安静脸左移时进一步外移到左颊外缘。 */
function taitaiFaceTransform(n: number, expr?: string): string {
  if (!expr) return '';
  const raw = TT_FACE_RAW[n];
  if (!raw) return '';
  const e = ((expr || 'normal') as TaitaiExpr) in TAITAI_FACE ? (expr as TaitaiExpr) : 'normal';
  const f = TAITAI_FACE[e];
  const k = TT_FACE_SCALE[n] || 1;
  const w = raw.w * k; const h = raw.h * k;
  // x：以左眼中心为基准的外脸颊位置；开心/安静整张脸左移，锚点外推到身体内侧允许的最小 x
  const outerLimit = e === 'happy' || e === 'quiet' ? 120 : e === 'thinking' ? 168 : 154;
  const minCx = 54 + w / 2;           // 左叶下方石体左缘内侧
  const maxCx = outerLimit - w / 2;   // 不碰眼镜/眼形安全线
  let cx = f.l.x - 92;
  cx = Math.min(Math.max(cx, minCx), Math.max(minCx, maxCx));
  // y：上缘固定贴在左叶下缘（约 y=260）以下 6px 的空白脸颊，底缘留在石体下缘内
  const cy = 266 + h / 2;
  return `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${k.toFixed(3)}) translate(${-raw.cx} ${-raw.cy})`;
}

function TaitaiHat(n: number) {
  if (n === 1) {
    // 蘑菇帽：伞盖压在苔藓与石顶之间，向右微歪
    return (
      <g>
        <ellipse cx="180" cy="170" rx="92" ry="10" fill={TC.shroomDeep} />
        <path d="M88 178 Q94 114 180 104 Q266 112 272 172 Q180 194 88 178Z" fill={TC.shroom} />
        <ellipse cx="146" cy="140" rx="12" ry="10" fill={TC.cream} />
        <ellipse cx="208" cy="126" rx="14" ry="11" fill={TC.cream} />
        <ellipse cx="240" cy="150" rx="8" ry="6" fill={TC.cream} />
        <ellipse cx="174" cy="158" rx="7" ry="5.5" fill={TC.cream} />
        <path d="M104 150 Q122 120 162 108" fill="none" stroke="rgba(255,255,255,.42)" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M98 174 Q180 188 266 166" fill="none" stroke="rgba(0,0,0,.10)" strokeWidth="4" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 2) {
    // 苔藓花环：一圈苔藓横过石顶，缀着奶油色小花
    return (
      <g>
        <path d="M148 180 Q172 148 220 142 Q272 148 294 176" fill="none" stroke={TC.moss} strokeWidth="16" strokeLinecap="round" />
        <path d="M148 180 Q172 148 220 142 Q272 148 294 176" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth="4" strokeLinecap="round" />
        {[
          [156, 174],
          [186, 154],
          [220, 146],
          [256, 152],
          [286, 170],
        ].map(([x, y]) => (
          <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="9" ry="6.5" fill={TC.mossDeep} transform={`rotate(-20 ${x} ${y})`} />
        ))}
        <path d={blossomPath(172, 166, 13)} fill={TC.cream} />
        <circle cx="172" cy="166" r="4" fill={TC.shroom} />
        <path d={blossomPath(210, 144, 12)} fill={TC.cream} />
        <circle cx="210" cy="144" r="3.6" fill={TC.shroom} />
        <path d={blossomPath(248, 148, 13)} fill={TC.cream} />
        <circle cx="248" cy="148" r="4" fill={TC.shroom} />
        <path d={blossomPath(284, 168, 11)} fill={TC.cream} />
        <circle cx="284" cy="168" r="3.2" fill={TC.shroom} />
      </g>
    );
  }

  if (n === 3) {
    // 露珠发卡：别在石面上的一枚露珠发夹，两侧小叶片
    return (
      <g transform="translate(74 8) translate(168 160) scale(1.32) translate(-168 -160)">
        <rect x="118" y="158" width="86" height="13" rx="6.5" fill={TC.clip} />
        <path d="M120 156 Q160 148 202 156" fill="none" stroke={TC.mossDeep} strokeWidth="5" strokeLinecap="round" />
        <circle cx="200" cy="164" r="6" fill={TC.mossDeep} />
        <path d="M128 158c0 9 5 14.5 9.5 17.5 4.5-3 9.5-8.5 9.5-17.5a9.5 9.5 0 0 0-19 0Z" fill={TC.dew} />
        <ellipse cx="123" cy="150" rx="2.8" ry="4.6" fill="rgba(255,255,255,.75)" transform="rotate(-18 123 150)" />
        <path d="M208 152q12-10 24-4-10 10-24 4Z" fill={TC.moss} />
        <path d="M196 176q-14-4-18-14 16-2 22 10Z" fill={TC.mossDeep} />
      </g>
    );
  }

  if (n === 4) {
    // 小瓢虫：停在苔藓顶上
    return (
      <g transform="translate(198 148) scale(1.24) translate(-198 -148)">
        <ellipse cx="198" cy="166" rx="20" ry="4" fill="rgba(0,0,0,.10)" />
        <ellipse cx="198" cy="146" rx="24" ry="18" fill="#c9605a" />
        <ellipse cx="176" cy="140" rx="9" ry="8" fill="#3f3b3f" />
        <path d="M198 130v32" fill="none" stroke="#3f3b3f" strokeWidth="2.4" />
        <circle cx="208" cy="138" r="4.5" fill="#3f3b3f" />
        <circle cx="214" cy="152" r="3.8" fill="#3f3b3f" />
        <circle cx="194" cy="156" r="3.4" fill="#3f3b3f" />
        <circle cx="206" cy="158" r="3" fill="#3f3b3f" />
        <path d="M170 134q-6-8-13-9" fill="none" stroke="#3f3b3f" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M172 132q-1-9-7-14" fill="none" stroke="#3f3b3f" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="204" cy="136" rx="7" ry="3.6" fill="rgba(255,255,255,.5)" transform="rotate(-18 204 136)" />
      </g>
    );
  }

  if (n === 5) {
    // 三叶草发夹：石面上一枚三叶草
    return (
      <g transform="translate(0 -14) translate(82 15) translate(150 145) scale(1.35) translate(-150 -145)">
        <circle cx="140" cy="146" r="11" fill={TC.moss} />
        <circle cx="160" cy="146" r="11" fill={TC.moss} />
        <circle cx="150" cy="132" r="11" fill={TC.moss} />
        <path d="M150 156v12" fill="none" stroke={TC.mossDeep} strokeWidth="4" strokeLinecap="round" />
        <circle cx="147" cy="143" r="2" fill="rgba(255,255,255,.5)" />
        <circle cx="143" cy="129" r="1.8" fill="rgba(255,255,255,.42)" />
      </g>
    );
  }

  if (n === 6) {
    // 小蘑菇丛：石面上两朵小蘑菇
    return (
      <g transform="translate(0 -24) translate(58 26) translate(160 143) scale(1.35) translate(-160 -143)">
        <path d="M140 162v-16" fill="none" stroke={TC.cream} strokeWidth="7" strokeLinecap="round" />
        <path d="M120 148q4-18 20-18t20 18Z" fill={TC.shroom} />
        <circle cx="132" cy="140" r="3" fill={TC.cream} />
        <circle cx="148" cy="136" r="2.4" fill={TC.cream} />
        <path d="M184 158v-11" fill="none" stroke={TC.cream} strokeWidth="6" strokeLinecap="round" />
        <path d="M168 148q3-14 16-14t16 14Z" fill={TC.shroomDeep} />
        <circle cx="178" cy="142" r="2.6" fill={TC.cream} />
      </g>
    );
  }

  return null;
}

function TaitaiGlasses(n: number, fit: [number, number, number] = [0, 1, 1]) {
  const gx = fit[1]; const gy = fit[2];
  if (n === 1) {
    // 叶脉圆框：叶脉只贴外上缘，不横穿瞳孔/眼形；镜圈按表情微调宽高
    return (
      <g>
        <g fill="none" stroke={TC.mossDeep} strokeWidth="4" strokeLinecap="round">
          <ellipse cx="185" cy="220" rx={28 * gx} ry={28 * gy} />
          <ellipse cx="251" cy="220" rx={28 * gx} ry={28 * gy} />
          <path d="M213 217q11-5 10 0" />
          <path d="M157 217l-18-5M279 217l18-5" />
        </g>
        <g fill="none" stroke={TC.dark} strokeWidth="2.4" strokeLinecap="round" opacity=".62">
          <path d={`M${185 - 27 * gx} ${220 - 3 * gy}q-0.5 ${2 * gy} 0 ${4 * gy}M${185 - 25 * gx} ${220 - 2 * gy}q${3 * gx} ${-2 * gy} ${6 * gx} ${-1 * gy}M${185 - 25 * gx} ${220 + 2 * gy}q${3 * gx} ${2 * gy} ${6 * gx} ${1 * gy}`} />
          <path d={`M${251 - 27 * gx} ${220 - 3 * gy}q-0.5 ${2 * gy} 0 ${4 * gy}M${251 - 25 * gx} ${220 - 2 * gy}q${3 * gx} ${-2 * gy} ${6 * gx} ${-1 * gy}M${251 - 25 * gx} ${220 + 2 * gy}q${3 * gx} ${2 * gy} ${6 * gx} ${1 * gy}`} />
        </g>
        <ellipse cx="175" cy="207" rx="6" ry="3" fill="rgba(255,255,255,.5)" transform="rotate(-32 175 207)" />
      </g>
    );
  }

  if (n === 2) {
    // 苔石方框：按表情局部调整框宽/框高，保持两镜框光学中心对准双眼
    const hw = 28 * gx; const hh = 24 * gy;
    return (
      <g>
        <rect x={185 - hw} y={220 - hh} width={hw * 2} height={hh * 2} rx={Math.min(16, hh * 0.7)} fill="rgba(255,255,255,.22)" stroke={TC.clip} strokeWidth="5" />
        <rect x={251 - hw} y={220 - hh} width={hw * 2} height={hh * 2} rx={Math.min(16, hh * 0.7)} fill="rgba(255,255,255,.22)" stroke={TC.clip} strokeWidth="5" />
        <path d="M213 216h10" fill="none" stroke={TC.clip} strokeWidth="5" strokeLinecap="round" />
        <path d="M157 218l-18-5M279 218l18-5" fill="none" stroke={TC.clip} strokeWidth="4" strokeLinecap="round" />
        <circle cx="172" cy="212" r="2.6" fill={TC.clip} opacity=".5" />
        <circle cx="252" cy="232" r="2.2" fill={TC.clip} opacity=".5" />
      </g>
    );
  }

  if (n === 3) {
    // 露珠墨镜
    return (
      <g>
        <ellipse cx="185" cy="220" rx={29 * gx} ry={23 * gy} fill={TC.dark} opacity=".48" />
        <ellipse cx="251" cy="220" rx={29 * gx} ry={23 * gy} fill={TC.dark} opacity=".48" />
        <path d="M212 216q12-5 12 0" fill="none" stroke={TC.dark} strokeWidth="6" strokeLinecap="round" />
        <path d="M156 216l-16-4M280 216l16-4" fill="none" stroke={TC.dark} strokeWidth="5" strokeLinecap="round" />
        <path d="M170 206l10-8M236 206l10-8" fill="none" stroke="rgba(255,255,255,.75)" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="185" cy="234" rx="14" ry="4" fill="rgba(255,255,255,.16)" />
      </g>
    );
  }

  if (n === 4) {
    // 老花半框：只留上半圈
    return (
      <g>
        <g fill="none" stroke={TC.shroomDeep} strokeWidth="4.5" strokeLinecap="round">
          <path d={`M${185 - 28 * gx} 222 A${28 * gx} ${28 * gy} 0 0 1 ${185 + 28 * gx} 222`} />
          <path d={`M${251 - 28 * gx} 222 A${28 * gx} ${28 * gy} 0 0 1 ${251 + 28 * gx} 222`} />
          <path d="M213 220h10" />
          <path d="M157 220l-16-6M279 220l16-6" />
        </g>
        <g fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="3" strokeLinecap="round">
          <path d={`M${186 - 26 * gx} ${224 + 2 * gy} Q186 ${228 + 10 * gy} ${186 + 26 * gx} ${224 + 2 * gy}`} />
          <path d={`M${250 - 26 * gx} ${226 + 2 * gy} Q250 ${230 + 10 * gy} ${250 + 26 * gx} ${226 + 2 * gy}`} />
        </g>
      </g>
    );
  }

  if (n === 5) {
    // 藤蔓圆框：镜圈像爬满藤蔓，镜角抽出小芽
    return (
      <g>
        <g fill="none" stroke={TC.moss} strokeWidth="4.6" strokeLinecap="round">
          <ellipse cx="186" cy="222" rx={28 * gx} ry={28 * gy} />
          <ellipse cx="249" cy="220" rx={28 * gx} ry={28 * gy} />
          <path d="M214 218q10-5 10 0" />
          <path d="M158 218l-18-5M277 217l18-5" />
        </g>
        <path d="M166 202q10-6 18 2M230 200q10-6 18 2" fill="none" stroke={TC.mossDeep} strokeWidth="2.6" strokeLinecap="round" opacity=".7" />
        <ellipse cx="146" cy="206" rx="8" ry="4" fill={TC.moss} transform="rotate(-28 146 206)" />
        <ellipse cx="292" cy="204" rx="8" ry="4" fill={TC.moss} transform="rotate(28 292 204)" />
        <circle cx="172" cy="210" r="2.4" fill={TC.cream} />
      </g>
    );
  }

  if (n === 6) {
    // 琥珀墨镜：一整副暖琥珀色镜片
    return (
      <g>
        <ellipse cx="186" cy="221" rx={29 * gx} ry={29 * gy} fill="rgba(214,168,96,.48)" stroke="#a8763f" strokeWidth="4.4" />
        <ellipse cx="249" cy="219" rx={29 * gx} ry={29 * gy} fill="rgba(214,168,96,.48)" stroke="#a8763f" strokeWidth="4.4" />
        <path d="M215 217q9-5 9 0" fill="none" stroke="#a8763f" strokeWidth="5" strokeLinecap="round" />
        <path d="M157 217l-16-5M278 216l16-5" fill="none" stroke="#a8763f" strokeWidth="4.4" strokeLinecap="round" />
        <path d="M168 208l10-8M231 206l10-8" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="3.4" strokeLinecap="round" />
      </g>
    );
  }

  return null;
}

function TaitaiFace(n: number) {
  if (n === 1) {
    // 蕨叶
    return (
      <g>
        <path d="M306 214 Q296 238 298 264" fill="none" stroke={TC.moss} strokeWidth="3.5" strokeLinecap="round" />
        {[
          [292, 222, -32],
          [310, 226, 32],
          [290, 238, -32],
          [308, 242, 32],
          [292, 252, -32],
          [306, 256, 32],
        ].map(([x, y, a]) => (
          <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="10" ry="4.4" fill={TC.mossDeep} transform={`rotate(${a} ${x} ${y})`} />
        ))}
        <path d="M304 218 Q295 240 297 258" fill="none" stroke="rgba(255,255,255,.45)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 2) {
    // 露珠
    return (
      <g>
        <ellipse cx="292" cy="250" rx="16" ry="4" fill="rgba(0,0,0,.07)" />
        <path d="M292 218c0 14 8 22 15 27 7-5 15-13 15-27a15 15 0 0 0-30 0Z" fill={TC.dew} />
        <path d="M282 236c0 7 3.6 10.5 6.4 13 2.8-2.5 6.4-6 6.4-13a6.4 6.4 0 0 0-12.8 0Z" fill={TC.dew} opacity=".8" />
        <path d="M308 234c0 5 2.6 7.6 4.6 9.4 2-1.8 4.6-4.4 4.6-9.4a4.6 4.6 0 0 0-9.2 0Z" fill={TC.dew} opacity=".7" />
        <ellipse cx="287" cy="232" rx="4" ry="6.5" fill="rgba(255,255,255,.72)" transform="rotate(-20 287 232)" />
        <ellipse cx="292" cy="240" rx="8" ry="3" fill="rgba(255,255,255,.3)" />
      </g>
    );
  }

  if (n === 3) {
    // 小雏菊
    return (
      <g>
        <path d={blossomPath(296, 238, 21)} fill={TC.cream} />
        <circle cx="296" cy="238" r="7.5" fill={TC.shroom} />
        <circle cx="292" cy="235" r="2.4" fill="rgba(255,255,255,.65)" />
        <path d="M278 256q-12 4-16 14 14 2 18-10Z" fill={TC.moss} />
        <path d="M314 224q12-4 16-14-14-2-18 10Z" fill={TC.mossDeep} />
        <path d={blossomPath(320, 262, 8)} fill={TC.stoneDeep} />
      </g>
    );
  }

  if (n === 4) {
    // 苔点
    return (
      <g>
        <circle cx="288" cy="228" r="8" fill={TC.moss} />
        <circle cx="308" cy="240" r="9" fill={TC.mossDeep} />
        <circle cx="294" cy="256" r="6" fill={TC.moss} opacity=".8" />
        <circle cx="285" cy="225" r="2.4" fill="rgba(255,255,255,.5)" />
        <circle cx="305" cy="237" r="2.6" fill="rgba(255,255,255,.45)" />
        <circle cx="292" cy="254" r="1.8" fill="rgba(255,255,255,.45)" />
      </g>
    );
  }

  if (n === 5) {
    // 小苔花簇：右颊三朵苔花
    return (
      <g>
        <path d={blossomPath(294, 232, 13)} fill={TC.cream} />
        <circle cx="294" cy="232" r="4" fill={TC.shroom} />
        <path d={blossomPath(312, 250, 10)} fill={TC.stoneDeep} />
        <circle cx="312" cy="250" r="3.2" fill={TC.mossDeep} />
        <path d={blossomPath(286, 256, 8)} fill={TC.cream} />
        <circle cx="286" cy="256" r="2.6" fill={TC.shroom} />
      </g>
    );
  }

  if (n === 6) {
    // 白石串：一串被苔线穿起的小石子
    return (
      <g>
        <path d="M276 220q12 20 4 42" fill="none" stroke={TC.mossDeep} strokeWidth="2.2" />
        <ellipse cx="286" cy="228" rx="9" ry="7" fill={TC.stoneDeep} />
        <ellipse cx="292" cy="244" rx="8" ry="6.5" fill={TC.cream} />
        <ellipse cx="288" cy="258" rx="7" ry="6" fill={TC.stone} />
        <ellipse cx="283" cy="225" rx="3" ry="2" fill="rgba(255,255,255,.6)" />
      </g>
    );
  }

  return null;
}

/* ================= 格格 gege：珊瑚红格纹布贴（眼 145/202,172） ================= */

const GC = {
  cloth: '#fd9674',
  clothDeep: '#dc9182',
  plaid: '#8a3f3a',
  cream: '#f1e4d2',
  thread: '#c9a26a',
  blue: '#5a7d9c',
  gold: '#e8b23f',
};

function GegeHat(n: number) {
  if (n === 1) {
    // 别针发带：一枚弯成大弧的安全别针
    return (
      <g>
        <path d="M98 120 Q104 76 196 70 Q286 72 296 112" fill="none" stroke={GC.thread} strokeWidth="8" strokeLinecap="round" />
        <path d="M114 126 Q196 88 286 120" fill="none" stroke={GC.thread} strokeWidth="5" strokeLinecap="round" />
        <circle cx="296" cy="122" r="9" fill="none" stroke={GC.thread} strokeWidth="5" />
        <circle cx="296" cy="122" r="3" fill="none" stroke={GC.thread} strokeWidth="2.4" />
        <rect x="96" y="110" width="26" height="16" rx="7" fill={GC.thread} transform="rotate(-18 109 118)" />
        <path d="M108 84 Q196 62 288 100" fill="none" stroke="rgba(255,255,255,.42)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="104" cy="118" r="2.4" fill={GC.cream} opacity=".8" />
      </g>
    );
  }

  if (n === 2) {
    // 纽扣发夹
    return (
      <g transform="translate(0 -20)">
        <rect x="106" y="108" width="184" height="16" rx="8" fill={GC.blue} transform="rotate(-2 198 116)" />
        <circle cx="196" cy="96" r="33" fill={GC.thread} />
        <circle cx="196" cy="96" r="25" fill="none" stroke="#e8cda0" strokeWidth="4" />
        <circle cx="186" cy="88" r="5" fill="#8a6b42" />
        <circle cx="206" cy="88" r="5" fill="#8a6b42" />
        <circle cx="186" cy="104" r="5" fill="#8a6b42" />
        <circle cx="206" cy="104" r="5" fill="#8a6b42" />
        <path d="M186 88l20 16M206 88l-20 16" fill="none" stroke={GC.cream} strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="182" cy="78" rx="9" ry="5" fill="rgba(255,255,255,.4)" transform="rotate(-30 182 78)" />
      </g>
    );
  }

  if (n === 3) {
    // 缝线扎带：一条带虚线针脚的布带 + 小结
    return (
      <g>
        <path d="M84 116 Q196 66 308 108" fill="none" stroke={GC.cloth} strokeWidth="26" strokeLinecap="round" />
        <path d="M84 116 Q196 66 308 108" fill="none" stroke={GC.cream} strokeWidth="3" strokeDasharray="9 10" strokeLinecap="round" />
        <path d="M92 106 Q196 60 300 100" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="300" cy="106" rx="16" ry="13" fill={GC.clothDeep} transform="rotate(-20 300 106)" />
        <path d="M310 110 q14 4 14 12" fill="none" stroke={GC.cloth} strokeWidth="10" strokeLinecap="round" />
        <path d="M302 114 q8 4 4 10" fill="none" stroke={GC.cloth} strokeWidth="7" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 4) {
    // 补丁小帽：小布帽 + 一块方形补丁和针脚
    return (
      <g>
        <path d="M86 116 Q98 68 196 62 Q296 68 306 114 Q196 136 86 116Z" fill={GC.cloth} />
        <rect x="78" y="102" width="236" height="22" rx="11" fill={GC.clothDeep} />
        <rect x="86" y="106" width="220" height="6" rx="3" fill="rgba(255,255,255,.28)" />
        <rect x="222" y="74" width="38" height="32" rx="5" fill={GC.blue} transform="rotate(-7 241 90)" />
        <rect x="226" y="78" width="30" height="24" rx="3" fill="none" stroke={GC.cream} strokeWidth="2.4" strokeDasharray="5 4" transform="rotate(-7 241 90)" />
        <path d="M124 96l12 5M146 86l12 5M108 106l10 4" fill="none" stroke={GC.cream} strokeWidth="3" strokeDasharray="6 5" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 5) {
    // 毛线球帽：顶着一团毛线，插着两根签子
    return (
      <g>
        <path d="M84 120 Q196 78 308 116" fill="none" stroke={GC.cloth} strokeWidth="12" strokeLinecap="round" />
        <circle cx="196" cy="92" r="32" fill={GC.clothDeep} />
        <path d="M172 76q24 12 48 4M168 96q26 16 56 6M176 112q22 10 42 0" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="3" />
        <path d="M150 60l92 64M242 58l-92 66" stroke={GC.thread} strokeWidth="4" strokeLinecap="round" />
        <circle cx="146" cy="57" r="6" fill={GC.gold} />
        <circle cx="246" cy="55" r="6" fill={GC.gold} />
      </g>
    );
  }

  if (n === 6) {
    // 顶针小帽：金色顶针扣在布面上
    return (
      <g>
        <path d="M112 122 Q116 74 196 70 Q276 74 280 122 Z" fill={GC.gold} />
        <ellipse cx="196" cy="122" rx="84" ry="10" fill="#d6a039" />
        {[128, 152, 176, 200, 224, 248].map((x, i) => (
          <circle key={x} cx={x} cy={i % 2 ? 100 : 110} r="2.6" fill="rgba(255,255,255,.45)" />
        ))}
        {[140, 164, 188, 212, 236].map((x) => (
          <circle key={`b${x}`} cx={x} cy="88" r="2.4" fill="rgba(255,255,255,.4)" />
        ))}
        <path d="M126 114 Q196 126 266 114" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  return null;
}

function GegeGlasses(n: number) {
  if (n === 1) {
    // 纽扣圆框
    return (
      <g>
        <g fill="none" stroke={GC.thread} strokeWidth="4.5" strokeLinecap="round">
          <circle cx="159" cy="158" r="27" />
          <circle cx="220" cy="158" r="27" />
          <path d="M186 155q4-4 7 0" />
          <path d="M132 154l-13-5M247 154l13-5" />
        </g>
        <circle cx="118" cy="150" r="11" fill={GC.thread} />
        <circle cx="118" cy="150" r="4" fill="#8a6b42" />
        <circle cx="261" cy="150" r="11" fill={GC.thread} />
        <circle cx="261" cy="150" r="4" fill="#8a6b42" />
      </g>
    );
  }

  if (n === 2) {
    // 缝线方框：虚线针脚描边
    return (
      <g>
        <rect x="131" y="135" width="54" height="46" rx="12" fill="rgba(255,255,255,.16)" stroke={GC.cream} strokeWidth="4" strokeDasharray="8 7" />
        <rect x="193" y="135" width="54" height="46" rx="12" fill="rgba(255,255,255,.16)" stroke={GC.cream} strokeWidth="4" strokeDasharray="8 7" />
        <path d="M185 156h8" fill="none" stroke={GC.cream} strokeWidth="4" strokeLinecap="round" />
        <path d="M131 154l-13-4M247 154l13-4" fill="none" stroke={GC.thread} strokeWidth="4" strokeLinecap="round" />
        <circle cx="158" cy="158" r="2.4" fill={GC.thread} opacity=".7" />
        <circle cx="219" cy="158" r="2.4" fill={GC.thread} opacity=".7" />
      </g>
    );
  }

  if (n === 3) {
    // 别针半框
    return (
      <g fill="none" stroke={GC.thread} strokeLinecap="round">
        <path d="M132 163 A27 27 0 0 1 186 163" strokeWidth="4.5" />
        <path d="M193 163 A27 27 0 0 1 247 163" strokeWidth="4.5" />
        <path d="M186 161h7" strokeWidth="4" />
        <path d="M247 161l12-4q10 0 11 8" strokeWidth="3.5" />
        <circle cx="270" cy="167" r="6.5" strokeWidth="3.5" />
        <path d="M132 161l-12-4" strokeWidth="3.5" />
      </g>
    );
  }

  if (n === 4) {
    // 晚霞星镜
    return (
      <g>
        <path d={starPath(159, 158, 28, 12)} fill="#a8543f" opacity=".52" />
        <path d={starPath(220, 158, 28, 12)} fill="#a8543f" opacity=".52" />
        <g fill="none" stroke={GC.gold} strokeWidth="2.6" strokeLinecap="round">
          <path d={starPath(159, 158, 28, 12)} />
          <path d={starPath(220, 158, 28, 12)} />
          <path d="M186 154q5-4 7 0" />
          <path d="M131 154l-13-4M248 154l13-4" />
        </g>
        <path d="M150 146l6-6M211 146l6-6" fill="none" stroke="rgba(255,255,255,.7)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 5) {
    // 顶针圆框：金色顶针感圆框，圈上有细密针点
    return (
      <g>
        <g fill="rgba(255,255,255,.14)" stroke={GC.gold} strokeLinecap="round">
          <circle cx="159" cy="158" r="27" strokeWidth="4.6" />
          <circle cx="220" cy="158" r="27" strokeWidth="4.6" />
          <path d="M186 155q4-4 7 0" fill="none" strokeWidth="4" />
          <path d="M132 154l-13-5M247 154l13-5" fill="none" strokeWidth="4" />
        </g>
        {[146, 159, 172, 207, 220, 233].map((x, i) => (
          <circle key={x} cx={x} cy={i % 2 ? 174 : 142} r="2.2" fill={GC.thread} opacity=".8" />
        ))}
        <path d="M149 150l7-6M210 150l7-6" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 线轴方框：木色方框，镜角挂着小线轴
    return (
      <g>
        <g fill="rgba(255,255,255,.16)" stroke="#8a6b42" strokeLinecap="round">
          <rect x="132" y="134" width="54" height="48" rx="10" strokeWidth="4.4" />
          <rect x="193" y="134" width="54" height="48" rx="10" strokeWidth="4.4" />
          <path d="M186 156h7" fill="none" strokeWidth="4" />
          <path d="M132 152l-14-5M247 152l14-5" fill="none" strokeWidth="4" />
        </g>
        <rect x="104" y="140" width="14" height="26" rx="6" fill={GC.cloth} />
        <rect x="104" y="140" width="14" height="6" rx="3" fill="#8a6b42" />
        <rect x="104" y="160" width="14" height="6" rx="3" fill="#8a6b42" />
        <path d="M118 148q8 4 12 0" fill="none" stroke={GC.cloth} strokeWidth="2.6" />
        <path d="M149 150l7-6M210 150l7-6" stroke="rgba(255,255,255,.55)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  return null;
}

function GegeFace(n: number) {
  if (n === 1) {
    // 十字绣小花
    return (
      <g stroke={GC.plaid} strokeWidth="3.6" strokeLinecap="round" fill="none">
        <path d="M234 184l12 12M246 184l-12 12" />
        <path d="M258 184l12 12M270 184l-12 12" />
        <path d="M234 208l12 12M246 208l-12 12" />
        <path d="M258 208l12 12M270 208l-12 12" />
        <circle cx="252" cy="202" r="4.2" fill={GC.gold} stroke="none" />
      </g>
    );
  }

  if (n === 2) {
    // 纽扣
    return (
      <g>
        <circle cx="262" cy="202" r="21" fill={GC.thread} />
        <circle cx="262" cy="202" r="15" fill="none" stroke={GC.cream} strokeWidth="3" />
        <circle cx="255" cy="196" r="3.6" fill="#8a6b42" />
        <circle cx="269" cy="196" r="3.6" fill="#8a6b42" />
        <circle cx="255" cy="208" r="3.6" fill="#8a6b42" />
        <circle cx="269" cy="208" r="3.6" fill="#8a6b42" />
        <path d="M255 196l14 12M269 196l-14 12" fill="none" stroke={GC.cream} strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="251" cy="190" rx="6" ry="3.4" fill="rgba(255,255,255,.4)" transform="rotate(-30 251 190)" />
      </g>
    );
  }

  if (n === 3) {
    // 线头
    return (
      <g fill="none" strokeLinecap="round" transform="translate(-7 0)">
        <path d="M240 196q12-10 22 0t10-4" stroke={GC.plaid} strokeWidth="4.2" />
        <path d="M246 212q12 10 26 2" stroke={GC.thread} strokeWidth="3.8" />
        <path d="M252 184q10 6 22 2" stroke={GC.thread} strokeWidth="3.2" />
        <path d="M240 204q8 4 6 12" stroke={GC.plaid} strokeWidth="3.2" />
        <circle cx="272" cy="192" r="4.5" fill={GC.plaid} stroke="none" />
        <circle cx="272" cy="214" r="3.6" fill={GC.thread} stroke="none" />
      </g>
    );
  }

  if (n === 4) {
    // 蓝花布贴
    return (
      <g transform="translate(-16 0) rotate(-6 262 202)">
        <rect x="240" y="180" width="44" height="44" rx="5" fill={GC.blue} />
        <rect x="245" y="185" width="34" height="34" rx="3" fill="none" stroke={GC.cream} strokeWidth="2.2" strokeDasharray="4 4" />
        <path d={blossomPath(256, 194, 9)} fill={GC.cream} />
        <circle cx="256" cy="194" r="3" fill={GC.gold} />
        <path d={blossomPath(270, 212, 7)} fill={GC.cream} />
        <circle cx="270" cy="212" r="2.4" fill={GC.gold} />
      </g>
    );
  }

  if (n === 5) {
    // 布头玫瑰：一朵卷起来的布花
    return (
      <g>
        <circle cx="262" cy="202" r="19" fill={GC.cloth} />
        <path d="M250 202q12-10 24 0q-12 10-24 0Z" fill={GC.clothDeep} opacity=".8" />
        <circle cx="262" cy="202" r="8" fill="none" stroke={GC.cream} strokeWidth="2.4" />
        <circle cx="262" cy="202" r="3.4" fill={GC.gold} />
        <path d="M244 214q-10 4-12 12q12 0 16-8Z" fill={GC.blue} />
      </g>
    );
  }

  if (n === 6) {
    // 纽扣串：三枚纽扣被线串在一起
    return (
      <g>
        <path d="M240 190q14 18 8 38" fill="none" stroke={GC.thread} strokeWidth="2.2" />
        <circle cx="250" cy="192" r="8" fill={GC.blue} />
        <circle cx="256" cy="206" r="7" fill={GC.gold} />
        <circle cx="252" cy="220" r="6" fill={GC.cream} />
        <circle cx="248" cy="190" r="1.6" fill={GC.cream} />
        <circle cx="254" cy="204" r="1.4" fill="#8a6b42" />
      </g>
    );
  }

  return null;
}

/* ================= 噜噜 lulu：丁香紫随身听（眼 184/235,173，机身上沿 y≈95） ================= */

const LC = {
  body: '#b6a1ce',
  bodyDeep: '#c6a5cc',
  deep: '#6c5a86',
  indigo: '#42557f',
  cream: '#f6f0f8',
  gold: '#d9b45c',
  mint: '#6fa08f',
  coral: '#d9776f',
};

function LuluHat(n: number) {
  if (n === 1) {
    // 耳机头带：头带跨过机身上沿，两侧耳罩落在正面左右
    return (
      <g>
        <path d="M118 138 Q124 76 210 68 Q296 76 302 136" fill="none" stroke={LC.deep} strokeWidth="20" strokeLinecap="round" />
        <ellipse cx="118" cy="146" rx="22" ry="24" fill={LC.deep} />
        <ellipse cx="302" cy="144" rx="22" ry="24" fill={LC.deep} />
        <ellipse cx="118" cy="146" rx="14" ry="15" fill={LC.indigo} />
        <ellipse cx="302" cy="144" rx="14" ry="15" fill={LC.indigo} />
        <path d="M112 136q-6 8-2 18" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="4" strokeLinecap="round" />
        <path d="M296 134q-6 8-2 18" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="4" strokeLinecap="round" />
        <path d="M142 86 Q180 70 210 70" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="4" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 2) {
    // 磁带贴纸：贴在机身上沿的彩色贴纸条，两端略翘
    return (
      <g>
        <rect x="80" y="96" width="232" height="26" rx="13" fill={LC.cream} transform="rotate(-2 196 109)" />
        <rect x="90" y="102" width="52" height="14" rx="7" fill={LC.coral} />
        <rect x="150" y="102" width="52" height="14" rx="7" fill={LC.gold} />
        <rect x="210" y="102" width="52" height="14" rx="7" fill={LC.mint} />
        <rect x="270" y="102" width="34" height="14" rx="7" fill={LC.indigo} />
        <path d="M80 108q-10 4-6 14" fill="none" stroke={LC.cream} strokeWidth="7" strokeLinecap="round" />
        <path d="M312 104q10 2 8 12" fill="none" stroke={LC.cream} strokeWidth="7" strokeLinecap="round" />
        <path d="M92 100h208" fill="none" stroke="rgba(255,255,255,.5)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 3) {
    // 音量旋钮：机身右上角带刻度的小旋钮 + 光晕
    return (
      <g>
        <circle cx="296" cy="94" r="32" fill="rgba(217,180,92,.26)" />
        <circle cx="296" cy="94" r="22" fill={LC.deep} />
        <circle cx="296" cy="94" r="14" fill={LC.gold} />
        <circle cx="296" cy="94" r="6" fill={LC.indigo} />
        <path d="M296 94l8-4" fill="none" stroke={LC.indigo} strokeWidth="3" strokeLinecap="round" />
        <path d="M296 64v-6M318 74l4-4M274 74l-4-4M326 94h6M266 94h-6" fill="none" stroke={LC.gold} strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="289" cy="86" rx="6" ry="4" fill="rgba(255,255,255,.45)" transform="rotate(-35 289 86)" />
      </g>
    );
  }

  if (n === 4) {
    // 随身听背带：绕过左上角的织物背带 + 金属扣
    return (
      <g>
        <path d="M78 120 Q80 66 148 56 Q202 50 236 78" fill="none" stroke={LC.coral} strokeWidth="22" strokeLinecap="round" />
        <path d="M78 120 Q80 66 148 56 Q202 50 236 78" fill="none" stroke="rgba(255,255,255,.45)" strokeWidth="2.6" strokeDasharray="8 8" />
        <rect x="216" y="66" width="34" height="26" rx="8" fill="none" stroke={LC.gold} strokeWidth="5" transform="rotate(24 233 79)" />
        <path d="M232 66v26" fill="none" stroke={LC.gold} strokeWidth="5" transform="rotate(24 233 79)" />
        <circle cx="112" cy="80" r="3.5" fill={LC.cream} opacity=".8" />
        <circle cx="152" cy="60" r="3.5" fill={LC.cream} opacity=".8" />
      </g>
    );
  }

  if (n === 5) {
    // 节拍发带：一条发带，上面立着高低不同的节拍条
    return (
      <g>
        <path d="M92 116 Q196 88 300 108" fill="none" stroke={LC.deep} strokeWidth="12" strokeLinecap="round" />
        <rect x="120" y="66" width="10" height="30" rx="5" fill={LC.mint} />
        <rect x="146" y="54" width="10" height="42" rx="5" fill={LC.gold} />
        <rect x="172" y="62" width="10" height="34" rx="5" fill={LC.coral} />
        <rect x="198" y="50" width="10" height="46" rx="5" fill={LC.mint} />
        <rect x="224" y="60" width="10" height="36" rx="5" fill={LC.gold} />
        <rect x="250" y="70" width="10" height="26" rx="5" fill={LC.coral} />
      </g>
    );
  }

  if (n === 6) {
    // 复古天线：右上角一根伸缩天线
    return (
      <g>
        <ellipse cx="286" cy="90" rx="24" ry="8" fill={LC.deep} opacity=".35" />
        <path d="M286 88V40" fill="none" stroke={LC.indigo} strokeWidth="5" strokeLinecap="round" />
        <path d="M286 62l14-10" fill="none" stroke={LC.indigo} strokeWidth="4" strokeLinecap="round" />
        <circle cx="286" cy="34" r="7" fill={LC.gold} />
        <circle cx="286" cy="88" r="9" fill={LC.deep} />
      </g>
    );
  }

  return null;
}

function LuluGlasses(n: number) {
  if (n === 1) {
    // 磁带窗墨镜：一条横跨双眼的长圆角深色镜带
    return (
      <g>
        <rect x="150" y="148" width="120" height="50" rx="22" fill={LC.indigo} opacity=".55" />
        <rect x="150" y="148" width="120" height="50" rx="22" fill="none" stroke={LC.deep} strokeWidth="3" />
        <rect x="158" y="154" width="104" height="8" rx="4" fill="rgba(255,255,255,.22)" />
        <path d="M150 170l-16-4M270 170l16-4" fill="none" stroke={LC.indigo} strokeWidth="5" strokeLinecap="round" />
        <path d="M166 184h28M214 184h28" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="3" strokeLinecap="round" />
        <path d="M164 160l10-8M228 160l10-8" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 2) {
    // 转盘圆框：两个圆框，中心各有一个小转轴
    return (
      <g>
        <g fill="none" stroke={LC.indigo} strokeWidth="4.5" strokeLinecap="round">
          <circle cx="184" cy="173" r="25" fill="rgba(246,240,248,.22)" />
          <circle cx="235" cy="173" r="25" fill="rgba(246,240,248,.22)" />
          <path d="M207 167q6-6 12 0" />
          <path d="M159 169l-14-5M260 169l14-5" />
        </g>
        <circle cx="184" cy="173" r="2.4" fill={LC.indigo} opacity=".65" />
        <circle cx="235" cy="173" r="2.4" fill={LC.indigo} opacity=".65" />
        <path d="M184 160v6M184 180v6M171 173h6M191 173h6" fill="none" stroke={LC.indigo} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M235 160v6M235 180v6M222 173h6M242 173h6" fill="none" stroke={LC.indigo} strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 3) {
    // 复古飞行员镜：上宽下窄 + 金属鼻梁
    return (
      <g>
        <path d="M156 162 Q182 150 208 162 Q205 186 182 194 Q159 186 156 162Z" fill={LC.indigo} opacity=".38" stroke={LC.gold} strokeWidth="3.5" />
        <path d="M212 162 Q238 150 264 162 Q261 186 238 194 Q215 186 212 162Z" fill={LC.indigo} opacity=".38" stroke={LC.gold} strokeWidth="3.5" />
        <path d="M208 160q6-6 4 2" fill="none" stroke={LC.gold} strokeWidth="3.5" strokeLinecap="round" />
        <path d="M156 166l-14-4M264 166l14-4" fill="none" stroke={LC.gold} strokeWidth="3.5" strokeLinecap="round" />
        <path d="M166 160l8-5M222 160l8-5" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 4) {
    // 夜航星镜
    return (
      <g>
        <path d={starPath(184, 173, 26, 12)} fill="#3f3a52" opacity=".28" />
        <path d={starPath(235, 173, 26, 12)} fill="#3f3a52" opacity=".28" />
        <g fill="none" stroke={LC.gold} strokeWidth="2.4" strokeLinecap="round">
          <path d={starPath(184, 173, 26, 12)} />
          <path d={starPath(235, 173, 26, 12)} />
          <path d="M211 169q6-5 8 0" />
          <path d="M157 169l-14-4M258 169l14-4" />
        </g>
        <path d="M176 162l6-6M227 162l6-6" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 5) {
    // 频谱条墨镜：镜带保持透光，频谱条贴在镜片下沿，不压住眼中心
    return (
      <g>
        <rect x="150" y="148" width="120" height="50" rx="22" fill="rgba(66,85,127,.5)" />
        <rect x="150" y="148" width="120" height="50" rx="22" fill="none" stroke={LC.deep} strokeWidth="3" />
        {[
          [166, 188, 8, LC.mint],
          [180, 184, 12, LC.gold],
          [194, 187, 9, LC.coral],
          [212, 183, 13, LC.gold],
          [226, 186, 10, LC.mint],
          [240, 188, 8, LC.coral],
        ].map(([x, y, h, fill]) => (
          <rect key={`${x}`} x={Number(x)} y={Number(y) - Number(h)} width="7" height={Number(h)} rx="3.5" fill={String(fill)} opacity=".85" />
        ))}
        <path d="M150 170l-16-4M270 170l16-4" fill="none" stroke={LC.indigo} strokeWidth="5" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 薄荷圆框：薄荷色细金属圆框
    return (
      <g>
        <g fill="rgba(111,160,143,.2)" stroke={LC.mint} strokeWidth="4.6" strokeLinecap="round">
          <circle cx="185" cy="172" r="25" />
          <circle cx="235" cy="172" r="25" />
          <path d="M210 167q6-6 12 0" fill="none" />
          <path d="M160 168l-14-5M260 168l14-5" fill="none" strokeWidth="4" />
        </g>
        <path d="M174 164l8-7M224 164l8-7" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  return null;
}

function LuluFace(n: number) {
  if (n === 1) {
    // 音符
    return (
      <g transform="translate(-17 0)">
        <ellipse cx="286" cy="216" rx="9" ry="7" fill={LC.deep} transform="rotate(-20 286 216)" />
        <path d="M294 214v-28" fill="none" stroke={LC.deep} strokeWidth="4" strokeLinecap="round" />
        <path d="M294 186q10 3 11 11" fill="none" stroke={LC.deep} strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="306" cy="204" rx="8" ry="6" fill={LC.deep} transform="rotate(-20 306 204)" />
        <path d="M313 202v-24" fill="none" stroke={LC.deep} strokeWidth="3.5" strokeLinecap="round" />
        <path d="M313 178q8 2 9 8" fill="none" stroke={LC.deep} strokeWidth="3.5" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 2) {
    // 闪电：整组向机身内侧收 8，浅色底圈微收到 22，保留尖角与对比
    return (
      <g transform="translate(-8 0)">
        <circle cx="292" cy="204" r="22" fill="rgba(217,180,92,.16)" />
        <path d="M300 182l-20 26h13l-9 24 22-28h-13l7-22Z" fill={LC.gold} />
        <path d="M294 190l-10 13" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="3" strokeLinecap="round" />
        <path d="M276 186l-4-8M312 194l4-6" fill="none" stroke={LC.gold} strokeWidth="3" strokeLinecap="round" />
        <circle cx="274" cy="200" r="2.6" fill={LC.gold} />
      </g>
    );
  }

  if (n === 3) {
    // 音量条：整组三条左移 8（四表情复核发现 happy 素材机身右缘更窄），保持底线、间距与高低顺序
    return (
      <g transform="translate(-8 0)">
        <rect x="276" y="212" width="9" height="18" rx="4.5" fill={LC.mint} />
        <rect x="289" y="202" width="9" height="28" rx="4.5" fill={LC.gold} />
        <rect x="302" y="190" width="9" height="40" rx="4.5" fill={LC.coral} />
        <path d="M276 212h9M289 202h9M302 190h9" fill="none" stroke="rgba(255,255,255,.45)" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="280" cy="234" r="2.2" fill={LC.deep} opacity=".5" />
        <circle cx="311" cy="190" r="2.2" fill={LC.deep} opacity=".5" />
      </g>
    );
  }

  if (n === 4) {
    // 磁带小方贴
    return (
      <g transform="rotate(-8 293 202)">
        <rect x="274" y="186" width="38" height="30" rx="6" fill={LC.indigo} />
        <rect x="280" y="192" width="26" height="15" rx="4" fill={LC.cream} />
        <circle cx="287" cy="199" r="4.5" fill={LC.indigo} />
        <circle cx="299" cy="199" r="4.5" fill={LC.indigo} />
        <circle cx="287" cy="199" r="1.6" fill={LC.cream} />
        <circle cx="299" cy="199" r="1.6" fill={LC.cream} />
      </g>
    );
  }

  if (n === 5) {
    // 磁带标签贴：一张写了字的小标签
    return (
      <g transform="translate(-12 0) rotate(-6 296 200)">
        <rect x="272" y="186" width="46" height="26" rx="4" fill={LC.cream} />
        <path d="M272 190h46" stroke={LC.coral} strokeWidth="3" />
        <path d="M278 197h32M278 203h24M278 208h30" fill="none" stroke="rgba(66,85,127,.45)" strokeWidth="2" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 小音符串：三颗连在一起的小音符
    return (
      <g fill="none" stroke={LC.indigo} strokeWidth="3.4" strokeLinecap="round">
        <ellipse cx="278" cy="212" rx="7" ry="5.4" fill={LC.indigo} stroke="none" transform="rotate(-20 278 212)" />
        <path d="M285 210v-20" />
        <ellipse cx="298" cy="206" rx="6.4" ry="5" fill={LC.indigo} stroke="none" transform="rotate(-20 298 206)" />
        <path d="M304 204v-18" />
        <ellipse cx="292" cy="190" rx="6" ry="4.6" fill={LC.gold} stroke="none" transform="rotate(-20 292 190)" />
        <path d="M285 190h7M304 186h5" strokeWidth="2.6" />
      </g>
    );
  }

  return null;
}

/* ---------------- 出口 ---------------- */

/** 脸贴统一做一点位移，避开各自的轮廓边缘。 */
const FACE_SHIFT: Record<string, string> = {
  gege: '',
  lulu: '',
};

/** 格格/噜噜眼镜按修后眼位与倾斜眼线对齐（苔苔改为按八种表情实测眼位逐表情对齐）。 */
const GLASSES_ALIGN: Record<string, string> = {
  gege: 'translate(169.5 143.5) rotate(-2) scale(1.2623 1) translate(-189.5 -158)',
  lulu: 'translate(192.5 177) rotate(3) scale(0.902 1) translate(-209.5 -173)',
};

export function CharacterAccessory({
  characterId,
  kind,
  value,
  expr,
}: {
  characterId: string;
  kind: AccessoryKind;
  value: string;
  expr?: string;
}): JSX.Element | null {
  const n = num(value);
  if (!n || n < 1 || n > 6) return null;
  // 苔苔：帽子保持头顶固定；眼镜跟随渲染表情的实测双眼；脸饰按表情锚到左侧外脸颊
  if (characterId === 'taitai') {
    if (kind === 'hat') return <g>{TaitaiHat(n)}</g>;
    if (kind === 'glasses') {
      const tr = taitaiGlassesTransform(n, expr);
      const fit = expr ? taitaiGlassesFit(n, expr) : ([0, 1, 1] as [number, number, number]);
      return <g transform={tr || undefined}>{TaitaiGlasses(n, fit)}</g>;
    }
    const tr = taitaiFaceTransform(n, expr);
    return <g transform={tr || undefined}>{TaitaiFace(n)}</g>;
  }
  const shift = kind === 'face' ? FACE_SHIFT[characterId] || '' : '';
  const align = kind === 'glasses' ? GLASSES_ALIGN[characterId] || '' : '';
  const wrap = (node: JSX.Element | null) => {
    if (!node) return null;
    const inner = align ? <g transform={align}>{node}</g> : node;
    return shift ? <g transform={shift}>{inner}</g> : inner;
  };
  if (characterId === 'gege') {
    return wrap(kind === 'hat' ? GegeHat(n) : kind === 'glasses' ? GegeGlasses(n) : GegeFace(n));
  }
  if (characterId === 'lulu') {
    return wrap(kind === 'hat' ? LuluHat(n) : kind === 'glasses' ? LuluGlasses(n) : LuluFace(n));
  }
  return null;
}
