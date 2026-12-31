// 朵朵 / 卷卷 / 点点三只宠物的专属配饰：帽子、眼镜、脸贴都按各自轮廓手工贴合 360×360 画布。

type Kind = 'hat' | 'glasses' | 'face';

const DUO = {
  cloud: '#9fb9d6',
  light: '#e8eff6',
  apricot: '#eda23f',
  apricotDark: '#d98a2c',
  indigo: '#4a648c',
  indigoDark: '#3a4f70',
  copper: '#c08a55',
  forest: '#3f5f4b',
  gold: '#e8b23f',
  cream: '#f7f3e8',
};

const JUAN = {
  paper: '#e6ad72',
  paperLight: '#fdab55',
  brown: '#6e4b32',
  tan: '#b98a5c',
  tanDark: '#9c7147',
  crimson: '#c65f5f',
  teal: '#6fa08f',
  cream: '#fbf1e2',
};

const DIAN = {
  pud: '#e6c46f',
  pudLight: '#fecd44',
  caramel: '#c98a4a',
  caramelDark: '#8a5a30',
  cherry: '#c9506a',
  cocoa: '#7c5a3a',
  cream: '#fff6e0',
};

/** 五角星路径，用于星形镜片与星形脸贴。 */
function starPath(cx: number, cy: number, R: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 ? r : R;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

/** 花瓣轮廓：控制点落在花尖与花谷上，得到圆润的菊花形。 */
function flowerPath(cx: number, cy: number, r: number, petals = 5, inner = 0.44) {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < petals * 2; i += 1) {
    const a = (Math.PI / petals) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * inner;
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[pts.length - 1], pts[0]);
  let d = `M${start[0].toFixed(1)} ${start[1].toFixed(1)}`;
  for (let i = 0; i < pts.length; i += 1) {
    const next = mid(pts[i], pts[(i + 1) % pts.length]);
    d += `Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${next[0].toFixed(1)} ${next[1].toFixed(1)}`;
  }
  return `${d}Z`;
}

/** 心形轮廓，用于心形镜片。 */
function heartPath(cx: number, cy: number, r: number) {
  return `M${cx} ${cy + r * 0.8} C${cx - r * 1.25} ${cy - r * 0.08} ${cx - r * 0.95} ${cy - r * 1.05} ${cx} ${cy - r * 0.42} C${cx + r * 0.95} ${cy - r * 1.05} ${cx + r * 1.25} ${cy - r * 0.08} ${cx} ${cy + r * 0.8} Z`;
}

/* ---------------- 朵朵：云朵（头顶 y≈104，眼 164/231 @174，r20） ---------------- */

function duoduoHat(n: number) {
  if (n === 2) {
    return (
      <g>
        <path d="M84 140 Q86 98 176 94 Q268 98 272 140 Z" fill={DUO.indigo} />
        <rect x="80" y="124" width="196" height="26" rx="13" fill={DUO.indigoDark} />
        {[100, 124, 148, 172, 196, 220, 244, 262].map((x) => (
          <path key={x} d={`M${x} 129v16`} stroke="rgba(255,255,255,.2)" strokeWidth="2.6" strokeLinecap="round" />
        ))}
        <circle cx="176" cy="82" r="13" fill={DUO.indigoDark} />
        <path d="M176 70v24M164 82h24" stroke="rgba(255,255,255,.16)" strokeWidth="2" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g>
        <path d="M96 142 Q100 118 180 116 Q258 118 262 140 Q180 152 96 142 Z" fill="#7d9cbd" />
        <path d="M84 138 Q82 96 176 90 Q258 92 272 122 Q276 136 254 142 Q170 152 96 146 Q84 144 84 138 Z" fill={DUO.cloud} />
        <path d="M185 92q18-10 12-21" stroke="#7d9cbd" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d="M104 134 Q176 144 258 132" stroke="rgba(255,255,255,.5)" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M126 108 Q180 98 236 106" stroke="rgba(255,255,255,.26)" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 4) {
    const pos: Array<[number, number, number]> = [
      [98, 140, 19],
      [126, 118, 20],
      [158, 105, 21],
      [198, 103, 21],
      [230, 114, 19],
      [246, 132, 17],
    ];
    return (
      <g>
        <path d="M94 148 Q102 112 176 104 Q248 112 252 146" fill="none" stroke={DUO.copper} strokeWidth="7" strokeLinecap="round" />
        {pos.map(([x, y, r], i) => (
          <g key={`${x}-${y}`}>
            <path d={flowerPath(x, y, r, 5, 0.34)} fill={DUO.cream} />
            <circle cx={x} cy={y} r={r * 0.28} fill={i % 2 ? DUO.gold : '#e9c46a'} />
          </g>
        ))}
        <path d="M138 128q12-9 18 0q-10 8-18 0Z" fill="#8fae7a" />
        <path d="M212 120q12-8 17 1q-10 7-17-1Z" fill="#8fae7a" />
      </g>
    );
  }

  if (n === 5) {
    // 云朵睡帽：奶油色夜帽，帽尖垂到右侧绒球
    return (
      <g>
        <path d="M104 124 Q106 62 178 56 Q250 62 252 124 Z" fill="#f7f3e8" />
        <path d="M104 124 Q178 140 252 124" fill="none" stroke="#e6dcc6" strokeWidth="14" strokeLinecap="round" />
        <path d="M202 64 Q240 50 248 32" fill="none" stroke="#f7f3e8" strokeWidth="16" strokeLinecap="round" />
        <circle cx="250" cy="24" r="14" fill="#efe4cd" />
        <path d="M122 106 Q178 94 234 106" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 小雨伞帽：淡蓝伞面扣在云顶上，右侧露出伞柄
    return (
      <g>
        <path d="M94 116 q21 15 42 0 q21 15 42 0 q21 15 42 0 q21 15 42 0 Q258 50 178 46 Q98 50 94 116 Z" fill="#a8cbe0" />
        <path d="M142 54 Q148 86 140 112" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="3" strokeLinecap="round" />
        <path d="M216 54 Q210 86 218 112" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="3" strokeLinecap="round" />
        <path d="M234 96 Q262 92 262 70" fill="none" stroke="#8aa9bf" strokeWidth="6" strokeLinecap="round" />
        <circle cx="262" cy="65" r="6.5" fill="#c08a55" />
      </g>
    );
  }

  return (
    <g>
      <ellipse cx="178" cy="124" rx="98" ry="12" fill={DUO.apricotDark} />
      <ellipse cx="178" cy="120" rx="98" ry="12" fill={DUO.apricot} />
      <path d="M112 122 Q114 64 178 60 Q242 64 244 122 Z" fill={DUO.apricot} />
      <path d="M120 116 Q178 130 236 116" stroke="rgba(255,255,255,.5)" strokeWidth="2.6" strokeDasharray="6 7" fill="none" strokeLinecap="round" />
      <path d="M132 104 Q178 94 226 102" stroke="rgba(255,255,255,.3)" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M252 110c0 9 4.6 13.6 8 16.8 3.4-3.2 8-7.8 8-16.8a8 8 0 0 0-16 0Z" fill="#bcd7ea" />
    </g>
  );
}

function duoduoGlasses(n: number) {
  if (n === 2) {
    return (
      <g fill="rgba(255,255,255,.12)" stroke={DUO.forest} strokeWidth="4.4" strokeLinecap="round">
        <ellipse cx="164" cy="174" rx="25" ry="21" />
        <ellipse cx="231" cy="173" rx="25" ry="21" />
        <path d="M189 170q6-4 12 0" fill="none" />
        <path d="M139 170l-21-5M256 169l21-5" fill="none" strokeWidth="3.2" />
        <path d="M151 166l9-8M218 165l9-8" stroke="rgba(255,255,255,.55)" strokeWidth="2.8" fill="none" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g>
        <path d={starPath(164, 174, 32, 14.5)} fill="#3f4b57" opacity=".52" />
        <path d={starPath(231, 173, 32, 14.5)} fill="#3f4b57" opacity=".52" />
        <g fill="none" stroke="#3f4b57" strokeWidth="3.2" strokeLinecap="round">
          <path d="M194 171q6-4 11 0" />
          <path d="M134 168l-17-5M262 167l17-5" />
        </g>
        <g stroke="rgba(255,255,255,.72)" strokeWidth="2.8" strokeLinecap="round">
          <path d="M154 165l9-8M221 164l9-8" />
        </g>
      </g>
    );
  }

  if (n === 4) {
    return (
      <g>
        <rect x="137" y="151" width="54" height="46" rx="12" fill="rgba(255,255,255,.18)" stroke="#a8763f" strokeWidth="4" />
        <rect x="204" y="150" width="54" height="46" rx="12" fill="rgba(255,255,255,.18)" stroke="#a8763f" strokeWidth="4" />
        <g fill="none" stroke="#a8763f" strokeWidth="4" strokeLinecap="round">
          <path d="M191 170q6-3 13 0" />
          <path d="M137 166l-19-4M258 165l19-4" />
        </g>
        <g stroke="rgba(255,255,255,.55)" strokeWidth="2.6" strokeLinecap="round">
          <path d="M148 167l10-9M215 166l10-9" />
        </g>
      </g>
    );
  }

  if (n === 5) {
    // 心动粉镜：心形镜片
    return (
      <g>
        <path d={heartPath(164, 174, 22)} fill="rgba(233,150,170,.3)" stroke="#c96f8b" strokeWidth="3.4" />
        <path d={heartPath(231, 173, 22)} fill="rgba(233,150,170,.3)" stroke="#c96f8b" strokeWidth="3.4" />
        <path d="M188 168q7-4 14 0" fill="none" stroke="#c96f8b" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M140 170l-20-5M254 169l20-5" fill="none" stroke="#c96f8b" strokeWidth="3" strokeLinecap="round" />
        <path d="M155 164l5-5M222 163l5-5" stroke="rgba(255,255,255,.7)" strokeWidth="2.8" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 潜水面镜：一整片淡蓝镜窗
    return (
      <g>
        <rect x="126" y="150" width="140" height="48" rx="22" fill="rgba(122,190,200,.34)" stroke="#4f7f8a" strokeWidth="4.5" />
        <path d="M196 152v44" fill="none" stroke="#4f7f8a" strokeWidth="4" />
        <rect x="112" y="160" width="14" height="26" rx="6" fill="#4f7f8a" />
        <rect x="266" y="160" width="14" height="26" rx="6" fill="#4f7f8a" />
        <path d="M112 172h-16M280 172h16" fill="none" stroke="#4f7f8a" strokeWidth="4" strokeLinecap="round" />
        <path d="M138 162l10-6M204 162l10-6" stroke="rgba(255,255,255,.7)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g fill="rgba(255,255,255,.1)" stroke={DUO.copper} strokeWidth="3.4" strokeLinecap="round">
      <circle cx="164" cy="174" r="24" />
      <circle cx="231" cy="173" r="24" />
      <path d="M188 170q9-5 18 0" fill="none" />
      <path d="M140 170l-22-6M255 169l22-6" fill="none" strokeWidth="3" />
      <path d="M152 164l9-8M219 163l9-8" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" fill="none" />
    </g>
  );
}

function duoduoFace(n: number) {
  if (n === 2) {
    // 金色太阳：整组微调至右侧安全区（289,202），保留圆盘/八道光芒/高光；
    // 缩短短右下与正下方碰到身体透明边缘的光芒（135°:24、180°:24，45°:30）
    return (
      <g>
        <circle cx="289" cy="202" r="17" fill={DUO.gold} />
        {([[0, 31], [45, 30], [90, 31], [135, 24], [180, 24], [225, 31], [270, 31], [315, 31]] as Array<[number, number]>).map(([a, ro]) => (
          <path key={a} d={`M289 179v-${ro - 23}`} stroke={DUO.gold} strokeWidth="3.4" strokeLinecap="round" transform={`rotate(${a} 289 202)`} />
        ))}
        <circle cx="283" cy="196" r="2.8" fill="rgba(255,255,255,.85)" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g>
        <path d={flowerPath(274, 197, 21, 6, 0.38)} fill={DUO.cream} />
        <circle cx="274" cy="197" r="6.6" fill={DUO.gold} />
        <path d="M290 212q12-9 16-2q-9 9-16 2Z" fill="#8fae7a" />
      </g>
    );
  }

  if (n === 4) {
    return (
      <g transform="translate(4 3) rotate(-16 277 200)">
        <rect x="251" y="187" width="52" height="26" rx="8" fill="#e7d3b6" />
        <rect x="265" y="191" width="26" height="18" rx="5" fill="rgba(255,255,255,.5)" />
        {[[257, 194], [257, 200], [257, 206], [299, 194], [299, 200], [299, 206]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="rgba(0,0,0,.16)" />
        ))}
      </g>
    );
  }

  if (n === 5) {
    // 棉花糖腮红：两颊淡粉，加两点高光
    return (
      <g transform="translate(0 5)">
        <ellipse cx="124" cy="192" rx="18" ry="10" fill="rgba(240,150,175,.42)" />
        <ellipse cx="272" cy="196" rx="18" ry="10" fill="rgba(240,150,175,.42)" />
        <circle cx="112" cy="186" r="2.2" fill="rgba(255,255,255,.8)" />
        <circle cx="284" cy="190" r="2.2" fill="rgba(255,255,255,.8)" />
      </g>
    );
  }

  if (n === 6) {
    // 彩虹弧贴：安全区位于镜框下缘与身体透明缺口之间（y205..219），压扁弧高保持三色同心与端点完整
    return (
      <g fill="none" strokeLinecap="round">
        <path d="M250 217a22 10 0 0 1 44 0" stroke="#e08a8a" strokeWidth="3.8" />
        <path d="M256 217a16 6.4 0 0 1 32 0" stroke="#e8b23f" strokeWidth="3.8" />
        <path d="M262 217a10 2.8 0 0 1 20 0" stroke="#7fa8c9" strokeWidth="3.8" />
      </g>
    );
  }

  return (
    <g fill="#6fa9cf">
      {/* 雨滴脸贴：主滴移到右脸颊安全区，小滴向主滴收拢并留在身体轮廓内（保留高光与大小关系） */}
      <g transform="translate(-7 16)">
        <path d="M275 172c0 18 9.6 27.2 16.5 34 7.2-6.8 16.5-16 16.5-34a16.5 16.5 0 0 0-33 0Z" />
        <path d="M281 188q4-5 10-4" stroke="rgba(255,255,255,.75)" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      <path d="M294 212c0 8 3.8 12 6.8 15 3-3 6.8-7 6.8-15a6.8 6.8 0 0 0-13.6 0Z" opacity=".78" transform="translate(-34 0)" />
    </g>
  );
}

/* ---------------- 卷卷：纸卷（头顶 y≈72，眼 146/198 @166，r18） ---------------- */

function juanjuanHat(n: number) {
  if (n === 2) {
    return (
      <g>
        <path d="M64 136 Q68 90 170 84 Q266 88 272 132 Z" fill={JUAN.tan} />
        <rect x="62" y="112" width="206" height="27" rx="13" fill={JUAN.tanDark} />
        {[88, 112, 136, 160, 184, 208, 232, 256].map((x) => (
          <path key={x} d={`M${x} 117v17`} stroke="rgba(255,255,255,.2)" strokeWidth="2.6" strokeLinecap="round" />
        ))}
        <circle cx="172" cy="76" r="13" fill={JUAN.brown} />
        <path d="M172 65v22M161 76h22" stroke="rgba(255,255,255,.16)" strokeWidth="2" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g>
        <path d="M62 132 Q68 86 170 78 Q272 82 300 118" fill="none" stroke={JUAN.crimson} strokeWidth="11" strokeLinecap="round" />
        <path d="M64 126 Q70 90 170 82" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="3" strokeLinecap="round" />
        <path d="M286 112C272 92 250 96 252 112c2 12 22 12 34 6Z" fill={JUAN.crimson} />
        <path d="M286 112c12-20 36-16 34 0-2 14-24 14-34 6Z" fill={JUAN.crimson} />
        <circle cx="286" cy="116" r="7" fill="#a94b4b" />
        <path d="M282 122q-6 18-20 26M292 122q8 16 22 20" fill="none" stroke={JUAN.crimson} strokeWidth="7" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 4) {
    return (
      <g>
        <path d="M70 130 Q76 86 172 80 Q266 84 286 112" fill="none" stroke={JUAN.teal} strokeWidth="8" strokeLinecap="round" />
        <g transform="rotate(-9 209 104)">
          <rect x="188" y="82" width="42" height="44" rx="4" fill={JUAN.cream} />
          <rect x="183" y="77" width="52" height="54" rx="6" fill="none" stroke={JUAN.cream} strokeWidth="5" strokeDasharray="3 5" />
          <rect x="193" y="87" width="32" height="34" rx="3" fill="none" stroke={JUAN.crimson} strokeWidth="2" />
          <path d="M199 95h20M199 103h13M199 111h20" stroke={JUAN.brown} strokeWidth="2.2" strokeLinecap="round" opacity=".7" />
        </g>
      </g>
    );
  }

  if (n === 5) {
    // 邮差小帽：邮局绿圆帽 + 帽檐 + 徽章
    return (
      <g>
        <path d="M104 128 Q108 74 178 68 Q248 74 252 128 Z" fill={JUAN.teal} />
        <path d="M96 128 Q178 150 260 128 Q178 138 96 128 Z" fill="#5b8a79" />
        <circle cx="178" cy="96" r="14" fill={JUAN.cream} />
        <circle cx="178" cy="96" r="7.5" fill={JUAN.crimson} />
        <path d="M118 118 Q178 132 238 118" fill="none" stroke="rgba(255,255,255,.32)" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 牛皮纸折帽：一只折纸三角帽
    return (
      <g>
        <path d="M100 126 L178 64 L256 126 Z" fill="#d2ab74" />
        <path d="M178 64 L148 126M178 64 L210 126" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="3" />
        <rect x="92" y="120" width="172" height="14" rx="7" fill="#b98a5c" />
        <path d="M124 106h12M222 100h12" fill="none" stroke="#a97b4c" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g>
      <path d="M58 128 Q66 86 170 80 Q274 84 292 120 Q294 132 276 132 Q168 144 62 138 Q52 134 58 128 Z" fill={JUAN.tan} />
      <path d="M228 128 Q286 120 308 132 Q310 142 292 142 Q250 146 224 139 Z" fill={JUAN.tanDark} />
      <path d="M118 96 Q186 112 268 100" stroke="rgba(255,255,255,.26)" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M66 130 Q170 146 284 130" stroke={JUAN.brown} strokeWidth="3" fill="none" strokeLinecap="round" opacity=".3" />
      <circle cx="176" cy="82" r="5.4" fill={JUAN.brown} opacity=".85" />
    </g>
  );
}

function juanjuanGlasses(n: number) {
  if (n === 2) {
    return (
      <g>
        <rect x="131" y="148" width="48" height="44" rx="10" fill="rgba(255,255,255,.14)" stroke={JUAN.brown} strokeWidth="3.6" />
        <rect x="194" y="148" width="48" height="44" rx="10" fill="rgba(255,255,255,.14)" stroke={JUAN.brown} strokeWidth="3.6" />
        <rect x="125" y="142" width="60" height="56" rx="12" fill="none" stroke={JUAN.cream} strokeWidth="4.6" strokeDasharray="3 5" />
        <rect x="188" y="142" width="60" height="56" rx="12" fill="none" stroke={JUAN.cream} strokeWidth="4.6" strokeDasharray="3 5" />
        <path d="M179 168q7-3 15 0M125 165l-22-6M248 164l22-6" fill="none" stroke={JUAN.brown} strokeWidth="3.4" strokeLinecap="round" />
        <path d="M141 162l8-7M204 162l8-7" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 3) {
    // 半框阅读镜：上缘镜圈 + 镜桥 + 镜腿，下半留空不挡眼睛
    return (
      <g fill="none" stroke={JUAN.brown} strokeWidth="4" strokeLinecap="round">
        <path d="M133 174 A22 21 0 0 1 177 174" />
        <path d="M196 174 A22 21 0 0 1 240 174" />
        <path d="M177 170q9-5 19 0" />
        <path d="M133 170l-22-6M240 169l22-6" strokeWidth="3.2" />
        <circle cx="133" cy="174" r="3" fill={JUAN.brown} stroke="none" />
        <circle cx="177" cy="174" r="3" fill={JUAN.brown} stroke="none" />
        <circle cx="196" cy="174" r="3" fill={JUAN.brown} stroke="none" />
        <circle cx="240" cy="174" r="3" fill={JUAN.brown} stroke="none" />
      </g>
    );
  }

  if (n === 4) {
    return (
      <g>
        <path d={starPath(155, 172, 30, 13.5)} fill="#8a4a3a" opacity=".54" />
        <path d={starPath(218, 171, 30, 13.5)} fill="#8a4a3a" opacity=".54" />
        <g fill="none" stroke={JUAN.brown} strokeWidth="3.2" strokeLinecap="round">
          <path d="M183 168q6-4 12 0" />
          <path d="M124 168l-18-5M250 167l18-5" />
        </g>
        <g stroke="rgba(255,255,255,.7)" strokeWidth="2.8" strokeLinecap="round">
          <path d="M146 164l8-8M209 163l8-8" />
        </g>
      </g>
    );
  }

  if (n === 5) {
    // 火漆圆框：赤陶红双圈，镜角一枚火漆点
    return (
      <g>
        <g fill="rgba(190,90,85,.14)" stroke="#b4483f" strokeLinecap="round">
          <circle cx="155" cy="172" r="24" strokeWidth="5" />
          <circle cx="218" cy="172" r="24" strokeWidth="5" />
          <path d="M179 168q7-4 15 0" fill="none" strokeWidth="3.4" />
          <path d="M131 168l-20-6M242 167l20-6" fill="none" strokeWidth="3" />
        </g>
        <circle cx="130" cy="148" r="7" fill="#b4483f" />
        <circle cx="243" cy="148" r="5" fill="#c9705f" />
        <path d="M141 164l8-7M204 164l8-7" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 邮包方框：牛皮纸色方框，四角针脚
    return (
      <g>
        <rect x="131" y="150" width="48" height="44" rx="8" fill="rgba(255,255,255,.16)" stroke="#8a6b42" strokeWidth="4" />
        <rect x="194" y="150" width="48" height="44" rx="8" fill="rgba(255,255,255,.16)" stroke="#8a6b42" strokeWidth="4" />
        <path d="M179 168q7-4 15 0" fill="none" stroke="#8a6b42" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M131 166l-20-6M242 165l20-6" fill="none" stroke="#8a6b42" strokeWidth="3" strokeLinecap="round" />
        <path d="M136 155h10M136 189h10M199 155h10M199 189h10" stroke={JUAN.cream} strokeWidth="2.4" strokeDasharray="3 3" strokeLinecap="round" />
        <path d="M141 164l8-7M204 164l8-7" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g fill="rgba(255,255,255,.1)" stroke={JUAN.brown} strokeWidth="3.2" strokeLinecap="round">
      <circle cx="155" cy="172" r="24" />
      <circle cx="218" cy="172" r="24" />
      <path d="M179 168q7-4 15 0" fill="none" />
      <path d="M131 168l-20-6M242 167l20-6" fill="none" strokeWidth="3" />
      <path d="M141 164l8-7M204 164l8-7" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" fill="none" />
    </g>
  );
}

function juanjuanFace(n: number) {
  if (n === 2) {
    return (
      <g>
        <circle cx="258" cy="203" r="21" fill="none" stroke={JUAN.crimson} strokeWidth="3.4" strokeDasharray="5 5" />
        <path d="M242 196h30M242 204h30M242 212h22" stroke={JUAN.crimson} strokeWidth="3" strokeLinecap="round" opacity=".8" />
        <circle cx="258" cy="203" r="8" fill="none" stroke={JUAN.crimson} strokeWidth="2.6" opacity=".55" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g transform="rotate(14 258 205)">
        <rect x="234" y="192" width="48" height="26" rx="8" fill={JUAN.cream} />
        <rect x="247" y="196" width="24" height="18" rx="5" fill="rgba(255,255,255,.6)" />
        {[[240, 199], [240, 205], [240, 211], [277, 199], [277, 205], [277, 211]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="rgba(0,0,0,.14)" />
        ))}
      </g>
    );
  }

  if (n === 4) {
    return (
      <g>
        <path d="M258 200C244 182 224 190 228 206c4 14 26 10 30 2Z" fill={JUAN.crimson} />
        <path d="M258 200c14-18 34-10 30 6-4 14-26 10-30 2Z" fill={JUAN.crimson} />
        <circle cx="258" cy="203" r="7" fill="#a94b4b" />
        <path d="M254 209q-6 16-18 22M262 209q8 14 20 18" fill="none" stroke={JUAN.crimson} strokeWidth="6" strokeLinecap="round" />
        <path d="M240 190q10-6 20 4" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 5) {
    // 航空邮戳：右脸颊一枚双圈邮戳
    return (
      <g>
        <circle cx="262" cy="204" r="27" fill="none" stroke={JUAN.crimson} strokeWidth="3.4" />
        <circle cx="262" cy="204" r="18" fill="none" stroke={JUAN.crimson} strokeWidth="2.4" opacity=".7" />
        <path d="M240 196h44M240 204h44M240 212h30" stroke={JUAN.crimson} strokeWidth="3" strokeLinecap="round" opacity=".72" />
        <path d="M250 188q6 30 0 32" stroke={JUAN.crimson} strokeWidth="2" fill="none" opacity=".45" />
      </g>
    );
  }

  if (n === 6) {
    // 蜡封印章：一枚带丝带尾的火漆印
    return (
      <g>
        <path d="M262 186c14-6 26 2 24 14-2 10-10 16-22 16-12-1-20-9-19-19 1-8 8-10 17-11Z" fill="#b4483f" />
        <circle cx="262" cy="202" r="9" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="2.4" />
        <path d="M256 205l6-7 6 7" fill="none" stroke="rgba(255,255,255,.7)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M252 218q-8 12-4 22M272 218q8 12 4 22" fill="none" stroke="#c9705f" strokeWidth="5" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g transform="rotate(-8 258 205)">
      <rect x="232" y="180" width="52" height="50" rx="4" fill={JUAN.cream} />
      <rect x="227" y="175" width="62" height="60" rx="6" fill="none" stroke={JUAN.cream} strokeWidth="5" strokeDasharray="3 5" />
      <rect x="238" y="186" width="40" height="38" rx="3" fill="none" stroke={JUAN.teal} strokeWidth="2.2" />
      <path d="M248 196l10-6 10 6v12l-10 6-10-6Z" fill="none" stroke={JUAN.brown} strokeWidth="2" opacity=".7" />
      <path d="M248 196l10 7 10-7M258 203v9" stroke={JUAN.brown} strokeWidth="1.6" opacity=".55" />
    </g>
  );
}

/* ---------------- 点点：布丁（头顶 y≈70，眼 142/200 @174，r20） ---------------- */

function diandianHat(n: number) {
  if (n === 2) {
    return (
      <g>
        <path d="M202 124V76" stroke="#c9a26a" strokeWidth="5" strokeLinecap="round" />
        <path d="M138 80 Q156 30 202 28 Q248 30 266 80 Q240 70 202 80 Q164 70 138 80 Z" fill={DIAN.cherry} />
        <path d="M202 30 L164 78M202 30v50M202 30l38 48" fill="none" stroke={DIAN.cream} strokeWidth="2.4" opacity=".5" />
        <circle cx="202" cy="26" r="4.5" fill={DIAN.caramel} />
        <path d="M156 56 Q164 40 180 34" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g>
        <ellipse cx="176" cy="102" rx="88" ry="12" fill="#efdcb8" />
        <path d="M100 98 Q104 56 176 52 Q248 56 252 98 Z" fill={DIAN.cream} />
        <path d="M126 90 Q176 70 226 88" fill="none" stroke="rgba(255,255,255,.85)" strokeWidth="4" strokeLinecap="round" />
        <path d="M112 96q-4 6 2 10" fill="none" stroke="#ead7b4" strokeWidth="3" strokeLinecap="round" />
        <path d="M186 54q14 2 16 14q2 10-8 12" fill="none" stroke="#ead7b4" strokeWidth="4" strokeLinecap="round" />
        <circle cx="196" cy="80" r="4.5" fill={DIAN.cream} />
      </g>
    );
  }

  if (n === 4) {
    return (
      <g>
        <path d="M140 98 Q152 78 178 78" fill="none" stroke="#6a8f63" strokeWidth="3.6" strokeLinecap="round" />
        <path d="M168 112 Q174 88 178 78" fill="none" stroke="#6a8f63" strokeWidth="3.6" strokeLinecap="round" />
        <path d="M178 78q18-11 30-2q-14 12-30 2Z" fill="#7fa86f" />
        <circle cx="140" cy="110" r="13" fill={DIAN.cherry} />
        <circle cx="168" cy="118" r="12" fill={DIAN.cherry} />
        <circle cx="136" cy="105" r="3.6" fill="rgba(255,255,255,.7)" />
        <circle cx="164" cy="114" r="3.2" fill="rgba(255,255,255,.7)" />
        <rect x="196" y="112" width="46" height="11" rx="5.5" fill={DIAN.caramel} />
        <circle cx="196" cy="117.5" r="6" fill={DIAN.caramelDark} />
      </g>
    );
  }

  if (n === 5) {
    // 巧克力脆皮帽：脆皮淋面 + 一颗樱桃
    return (
      <g>
        <path d="M92 108 Q96 58 180 54 Q264 58 268 108 Q250 96 232 108 Q214 120 196 106 Q178 92 160 106 Q142 120 124 106 Q108 96 92 108 Z" fill="#6d4a2f" />
        <path d="M118 80 Q148 62 184 62" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="4" strokeLinecap="round" />
        <path d="M180 52V36" fill="none" stroke="#6a8f63" strokeWidth="3" strokeLinecap="round" />
        <circle cx="180" cy="48" r="9" fill={DIAN.cherry} />
        <circle cx="177" cy="45" r="2.4" fill="rgba(255,255,255,.75)" />
      </g>
    );
  }

  if (n === 6) {
    // 薄荷奶油帽：薄荷色奶油顶
    return (
      <g>
        <ellipse cx="180" cy="100" rx="90" ry="12" fill="#8fd2bf" />
        <path d="M100 98 Q104 54 180 50 Q256 54 260 98 Z" fill="#b8e6d5" />
        <path d="M134 88 Q180 68 226 88" fill="none" stroke="rgba(255,255,255,.72)" strokeWidth="4" strokeLinecap="round" />
        <circle cx="180" cy="46" r="8" fill="#f6f0f8" />
      </g>
    );
  }

  return (
    <g>
      <path d="M92 118 Q96 84 146 74 Q178 62 210 74 Q262 84 268 118 Q176 134 92 118 Z" fill="#f8ecd4" />
      <path d="M92 118 Q176 134 268 118" fill="none" stroke="#d8bf98" strokeWidth="4" strokeLinecap="round" />
      <path d="M110 110q10 7 20 2M150 114q10 7 20 2M190 114q10 7 20 2M228 110q10 5 18 1" fill="none" stroke="#efe0c6" strokeWidth="3" strokeLinecap="round" />
      <path d="M132 86 Q178 70 226 84" fill="none" stroke="rgba(255,255,255,.7)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="196" cy="80" r="4" fill="#e8d6b6" />
    </g>
  );
}

function diandianGlasses(n: number) {
  if (n === 2) {
    return (
      <g transform="translate(0 -4)">
        <rect x="117" y="134" width="50" height="48" rx="12" fill="rgba(255,255,255,.2)" stroke={DIAN.caramel} strokeWidth="4" />
        <rect x="200" y="134" width="50" height="48" rx="12" fill="rgba(255,255,255,.2)" stroke={DIAN.caramel} strokeWidth="4" />
        <path d="M167 156q16-9 33 0M117 152l-19-5M250 151l19-5" fill="none" stroke={DIAN.caramel} strokeWidth="3.6" strokeLinecap="round" />
        <path d="M128 156l9-8M211 156l9-8" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 3) {
    return (
      <g transform="translate(0 -4)">
        <rect x="104" y="132" width="158" height="52" rx="26" fill={DIAN.cream} opacity=".42" />
        <rect x="104" y="132" width="158" height="52" rx="26" fill="none" stroke={DIAN.caramel} strokeWidth="4" />
        <path d="M183 134v48" stroke={DIAN.caramel} strokeWidth="4" strokeLinecap="round" />
        <rect x="88" y="144" width="16" height="28" rx="7" fill={DIAN.caramel} />
        <rect x="262" y="144" width="16" height="28" rx="7" fill={DIAN.caramel} />
        <path d="M88 158H68M278 158h20" stroke={DIAN.caramel} strokeWidth="5" strokeLinecap="round" />
        <path d="M118 146l12-6M150 146l12-6M200 146l12-6M232 146l12-6" stroke="rgba(255,255,255,.75)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 4) {
    return (
      <g transform="translate(0 -4)">
        <path d={starPath(142, 158, 31, 14.5)} fill="#5a4030" opacity=".52" />
        <path d={starPath(225, 158, 31, 14.5)} fill="#5a4030" opacity=".52" />
        <g fill="none" stroke={DIAN.cocoa} strokeWidth="3.2" strokeLinecap="round">
          <path d="M173 155q7-4 16 0" />
          <path d="M111 154l-18-5M257 154l18-5" />
        </g>
        <g stroke="rgba(255,255,255,.7)" strokeWidth="2.8" strokeLinecap="round">
          <path d="M133 150l8-8M216 150l8-8" />
        </g>
      </g>
    );
  }

  if (n === 5) {
    // 糖霜圆框：厚厚一圈糖霜，镜片里撒糖珠
    return (
      <g transform="translate(0 -4)">
        <circle cx="142" cy="158" r="24" fill="rgba(255,255,255,.2)" stroke="#fffdf6" strokeWidth="5.5" />
        <circle cx="225" cy="158" r="24" fill="rgba(255,255,255,.2)" stroke="#fffdf6" strokeWidth="5.5" />
        <circle cx="142" cy="158" r="24" fill="none" stroke={DIAN.caramel} strokeWidth="1.8" opacity=".55" />
        <circle cx="225" cy="158" r="24" fill="none" stroke={DIAN.caramel} strokeWidth="1.8" opacity=".55" />
        <path d="M167 155q16-9 33 0" fill="none" stroke="#fffdf6" strokeWidth="6" strokeLinecap="round" />
        <path d="M118 154l-18-5M249 153l18-5" fill="none" stroke="#fffdf6" strokeWidth="5" strokeLinecap="round" />
        {[[133, 150, -18, DIAN.cherry], [151, 165, 22, '#8fc1a9'], [218, 152, 12, '#8fc1a9'], [234, 166, -14, DIAN.cherry]].map(([x, y, a, c]) => (
          <rect key={`${x}-${y}`} x={Number(x) - 5} y={Number(y) - 2} width="10" height="4" rx="2" fill={String(c)} transform={`rotate(${a} ${x} ${y})`} />
        ))}
      </g>
    );
  }

  if (n === 6) {
    // 巧克力方框：可可方框 + 奶霜淋线
    return (
      <g transform="translate(0 -4)">
        <rect x="117" y="134" width="50" height="48" rx="10" fill="rgba(124,90,58,.26)" stroke="#6d4a2f" strokeWidth="5" />
        <rect x="200" y="134" width="50" height="48" rx="10" fill="rgba(124,90,58,.26)" stroke="#6d4a2f" strokeWidth="5" />
        <path d="M167 156q16-9 33 0" fill="none" stroke="#6d4a2f" strokeWidth="5" strokeLinecap="round" />
        <path d="M117 152l-19-5M250 151l19-5" fill="none" stroke="#6d4a2f" strokeWidth="4" strokeLinecap="round" />
        <path d="M123 146q6 7 12 0q6 7 12 0M206 146q6 7 12 0q6 7 12 0" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="3" strokeLinecap="round" />
        <path d="M131 152l8-7M214 152l8-7" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g transform="translate(0 -4)">
      <circle cx="142" cy="158" r="25" fill="rgba(255,255,255,.12)" stroke={DIAN.cocoa} strokeWidth="3.6" />
      <circle cx="225" cy="158" r="25" fill="rgba(255,255,255,.12)" stroke={DIAN.cocoa} strokeWidth="3.6" />
      <path d="M167 154q16-9 33 0M117 154l-18-5M250 153l18-5" fill="none" stroke={DIAN.cocoa} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M118 134q-5-13 6-19M249 134q5-13-6-19" fill="none" stroke="#6a8f63" strokeWidth="3" strokeLinecap="round" />
      <circle cx="121" cy="140" r="8" fill={DIAN.cherry} />
      <circle cx="246" cy="140" r="8" fill={DIAN.cherry} />
      <path d="M129 152l9-7M212 152l9-7" stroke="rgba(255,255,255,.6)" strokeWidth="2.6" strokeLinecap="round" />
    </g>
  );
}

function diandianFace(n: number) {
  if (n === 2) {
    const seeds: Array<[number, number, number, string]> = [
      [236, 178, -20, DIAN.cherry],
      [252, 172, 18, '#8fc1a9'],
      [266, 184, -8, DIAN.caramel],
      [238, 194, 26, DIAN.cream],
      [256, 200, -24, DIAN.cherry],
      [270, 204, 12, '#8fc1a9'],
      [244, 210, -14, DIAN.caramel],
    ];
    return (
      <g>
        {seeds.map(([x, y, a, fill]) => (
          <rect key={`${x}-${y}`} x={x - 6} y={y - 2.6} width="12" height="5.2" rx="2.6" fill={fill} transform={`rotate(${a} ${x} ${y})`} />
        ))}
      </g>
    );
  }

  if (n === 3) {
    return (
      <g>
        <path d={starPath(250, 192, 21, 9.5)} fill="#b98a5c" />
        <path d={starPath(250, 192, 12, 5.4)} fill="#d8b083" />
        {[[250, 180], [241, 196], [259, 196]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.7" fill="#8a5a30" opacity=".6" />
        ))}
      </g>
    );
  }

  if (n === 4) {
    // 奶油小旗：按 R03 单独定位在修后右脸颊外侧（原尺寸约 0.8 倍），旗面向画面右侧。
    // 变换后旗杆起止：(252,184)->(252,214)，杆顶圆点 (252,181.5) r2.6，旗面 (255,187)->(287,198)->(255,209)。
    // 与右眼白/眼线右缘 (x≤241)、护目镜右缘 (x≈240) 及嘴 (x≤195) 保持 ≥8 源像素间距。
    return (
      <g>
        <circle cx="252" cy="181.5" r="2.6" fill={DIAN.caramel} />
        <path d="M252 184v30" stroke={DIAN.caramel} strokeWidth="3.2" strokeLinecap="round" />
        <path d="M255 187 Q287 187 287 198 Q287 209 255 209 Z" fill={DIAN.cream} />
        <path d="M256 198 Q270 197 282 198" fill="none" stroke={DIAN.caramel} strokeWidth="2.1" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 5) {
    // 焦糖笑脸贴：右脸颊一枚小笑脸
    return (
      <g>
        <circle cx="262" cy="196" r="17" fill={DIAN.caramel} />
        <circle cx="256" cy="192" r="2.4" fill="#fff6e0" />
        <circle cx="268" cy="192" r="2.4" fill="#fff6e0" />
        <path d="M255 200q7 7 14 0" fill="none" stroke="#fff6e0" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M247 182l-6-6M277 182l6-6" stroke={DIAN.caramelDark} strokeWidth="2.4" strokeLinecap="round" />
      </g>
    );
  }

  if (n === 6) {
    // 薄荷巧克力贴：一块淋了薄荷线的小巧克力
    return (
      <g transform="rotate(-10 260 196)">
        <rect x="242" y="178" width="36" height="34" rx="5" fill="#6d4a2f" />
        <path d="M246 189q7-6 14 0q7 6 14 0" fill="none" stroke="#b8e6d5" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M246 201q7-6 14 0q7 6 14 0" fill="none" stroke="#b8e6d5" strokeWidth="3.4" strokeLinecap="round" />
        <rect x="246" y="182" width="28" height="26" rx="3" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="2" />
      </g>
    );
  }

  return (
    <g>
      <path d="M240 182q-2-12 8-18M262 190q4-16 0-26" fill="none" stroke="#6a8f63" strokeWidth="3" strokeLinecap="round" />
      <path d="M258 168q16-12 28-2q-12 12-28 2Z" fill="#7fa86f" />
      <circle cx="240" cy="192" r="11" fill={DIAN.cherry} />
      <circle cx="262" cy="202" r="10" fill={DIAN.cherry} />
      <circle cx="236" cy="188" r="3" fill="rgba(255,255,255,.7)" />
      <circle cx="259" cy="199" r="2.8" fill="rgba(255,255,255,.7)" />
    </g>
  );
}

/* ---------------- 对外组件 ---------------- */

const DELIVER: Record<string, Record<Kind, (n: number) => JSX.Element>> = {
  duoduo: { hat: duoduoHat, glasses: duoduoGlasses, face: duoduoFace },
  juanjuan: { hat: juanjuanHat, glasses: juanjuanGlasses, face: juanjuanFace },
  diandian: { hat: diandianHat, glasses: diandianGlasses, face: diandianFace },
};

/** 脸贴统一做一点位移，避开各自的轮廓边缘。 */
const FACE_SHIFT: Record<string, string> = {
  duoduo: '',
  juanjuan: 'translate(-5 3) translate(258 200) scale(0.72) translate(-258 -200)',
  // 点点脸贴贴在修后右脸颊外侧；face-4 奶油小旗使用自身最终坐标，不再叠加通用位移
  diandian: 'translate(12 6)',
};

/** 眼镜按修后眼位/眼线对齐：卷卷左移 6 并随眼线倾斜 -5°，点点按新眼距 76 缩放并下移对齐。 */
const GLASSES_ALIGN: Record<string, string> = {
  duoduo: '',
  juanjuan: 'translate(-6 0) rotate(-5 180.5 172.5)',
  diandian: 'translate(-0.96 4) scale(0.917 1)',
};

export function CharacterAccessory({ characterId, kind, value, expr }: { characterId: string; kind: Kind; value: string; expr?: string }): JSX.Element | null {
  const set = DELIVER[characterId];
  if (!set) return null;
  const matched = /^(hat|glasses|face)-([1-6])$/.exec(value);
  if (!matched || matched[1] !== kind) return null;
  const render = set[kind];
  const isDiandianFlag = characterId === 'diandian' && kind === 'face' && value === 'face-4';
  const shift = kind === 'face' && !isDiandianFlag ? FACE_SHIFT[characterId] : '';
  const glassesAlign = kind === 'glasses' ? GLASSES_ALIGN[characterId] || '' : '';
  // B3：点点安静表情的闭眼弧线更宽（右眼末端至 x=260），仅该表情把奶油小旗整体下移 16 源像素，
  // 使旗杆/旗面距右眼笔画 ≥6 源像素，同时完整旗面仍留在布丁主体内侧（y198→214，右侧仍留 ≥8px）。
  const flagCalm = isDiandianFlag && (expr === 'quiet' || expr === 'calm') ? 'translate(0 16)' : '';
  if (!shift && !glassesAlign && !flagCalm) return <g>{render(Number(matched[2]))}</g>;
  return (
    <g transform={shift || flagCalm || undefined}>
      <g transform={glassesAlign || undefined}>{render(Number(matched[2]))}</g>
    </g>
  );
}
