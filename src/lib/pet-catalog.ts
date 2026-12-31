export type CharacterId = 'duoduo' | 'jiejie' | 'juanjuan' | 'diandian' | 'taitai' | 'gege' | 'lulu' | 'jingjing' | 'anan' | 'yangyang' | 'didi' | 'wanwan';

export type Expression =
  | 'neutral'
  | 'happy'
  | 'angry'
  | 'thinking'
  | 'shook'
  | 'curious'
  | 'wink'
  | 'sleepy'
  | 'sad'
  | 'worried'
  | 'skeptical'
  | 'focused'
  | 'excited'
  | 'calm'
  | 'shy'
  | 'confused';

export type AccessoryKind = 'hat' | 'glasses' | 'face';

// The colour of the control differs from the softer base colour of its solid.
export const PALETTE = [
  ['蓝色','#8eb0f6','#437ef7','#004de9'], ['青碧','#a4dfe0','#27b5a2','#00957c'],
  ['紫罗兰','#b194f0','#8554f6','#3e00cd'], ['桃粉','#ef95cf','#e34798','#d3006d'],
  ['珊瑚红','#f29292','#e74241','#cf0100'], ['橙色','#f8c48b','#f47327','#d83f00'],
  ['天青','#92ddf2','#1bb4ce','#0093ad'], ['青柠','#d3ee96','#88c81c','#6aa400'],
  ['草绿','#a3e1bd','#36c15c','#009f13'],
];
export const validColor = (c:unknown): c is string => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c);
export const MIN_SIZE = 65;
export const MAX_SIZE = 130;

export type Character = {
  id: CharacterId; name: string; title: string; color: string; expression: Expression;
};

// The order continues around the curved selector, with a five-shape window.
export const CHARACTERS: Character[] = [
  { id:'duoduo', name:'朵朵', title:'云朵', color:'#f0af93', expression:'happy' },
  { id:'jingjing', name:'晶晶', title:'菱晶', color:'#8eb0f6', expression:'focused' },
  { id:'anan', name:'安安', title:'盾牌', color:'#a4dfe0', expression:'neutral' },
  { id:'taitai', name:'苔苔', title:'薄荷豆', color:'#92d4bc', expression:'thinking' },
  { id:'juanjuan', name:'卷卷', title:'软方块', color:'#f8c48b', expression:'curious' },
  { id:'diandian', name:'点点', title:'鹅卵石', color:'#f5d876', expression:'wink' },
  { id:'gege', name:'格格', title:'花朵', color:'#b194f0', expression:'angry' },
  { id:'yangyang', name:'阳阳', title:'太阳', color:'#ffaf65', expression:'excited' },
  { id:'didi', name:'滴滴', title:'水滴', color:'#8ecef5', expression:'shook' },
  { id:'wanwan', name:'弯弯', title:'弯月', color:'#d3ee96', expression:'sleepy' },
  { id:'lulu', name:'噜噜', title:'星星', color:'#92ddf2', expression:'calm' },
  { id:'jiejie', name:'姐姐', title:'爱心', color:'#ef95b1', expression:'shy' },
];

export const VISIBLE_CHARACTERS = CHARACTERS;
export const AVATAR_DEFAULT = 'jingjing';

export const EXPRESSIONS: { key: Expression; label: string }[] = [
  { key: 'neutral', label: '倾听' },
  { key: 'happy', label: '开心' },
  { key: 'angry', label: '生气' },
  { key: 'thinking', label: '思考' },
  { key: 'shook', label: '吃惊' },
  { key: 'curious', label: '好奇' },
  { key: 'wink', label: '眨眼' },
  { key: 'sleepy', label: '困倦' },
  { key: 'sad', label: '难过' },
  { key: 'worried', label: '担心' },
  { key: 'skeptical', label: '疑惑' },
  { key: 'focused', label: '专注' },
  { key: 'excited', label: '兴奋' },
  { key: 'calm', label: '安静' },
  { key: 'shy', label: '害羞' },
  { key: 'confused', label: '困惑' },
];

const faceKeys = EXPRESSIONS.map(e => e.key);
export function expressionsFor() { return faceKeys; }

export const ACCESSORIES: Record<AccessoryKind, { id: string; name: string }[]> = {
  hat: [
    { id: 'hat-1', name: '杏黄雨帽' },
    { id: 'hat-2', name: '靛蓝针织帽' },
    { id: 'hat-3', name: '雾蓝贝雷帽' },
    { id: 'hat-4', name: '雏菊花环' },
    { id: 'hat-5', name: '云朵睡帽' },
    { id: 'hat-6', name: '小雨伞帽' },
  ],
  glasses: [
    { id: 'glasses-1', name: '细铜圆框' },
    { id: 'glasses-2', name: '墨绿椭圆框' },
    { id: 'glasses-3', name: '暮色星镜' },
    { id: 'glasses-4', name: '暖棕阅读镜' },
    { id: 'glasses-5', name: '心动粉镜' },
    { id: 'glasses-6', name: '潜水面镜' },
  ],
  face: [
    { id: 'face-1', name: '雨滴脸贴' },
    { id: 'face-2', name: '金色太阳' },
    { id: 'face-3', name: '小雏菊贴' },
    { id: 'face-4', name: '纸胶布贴' },
    { id: 'face-5', name: '棉花糖腮红' },
    { id: 'face-6', name: '彩虹弧贴' },
  ],
};

type Names6 = [string, string, string, string, string, string];

const NAMES: Record<string, Record<AccessoryKind, Names6>> = {
  duoduo: {
    hat: ['杏黄雨帽', '靛蓝针织帽', '雾蓝贝雷帽', '雏菊花环', '云朵睡帽', '小雨伞帽'],
    glasses: ['细铜圆框', '墨绿椭圆框', '暮色星镜', '暖棕阅读镜', '心动粉镜', '潜水面镜'],
    face: ['雨滴脸贴', '金色太阳', '小雏菊贴', '纸胶布贴', '棉花糖腮红', '彩虹弧贴'],
  },
  juanjuan: {
    hat: ['邮差扁帽', '焦糖针织帽', '卷轴缎带', '邮票发带', '邮差小帽', '牛皮纸折帽'],
    glasses: ['邮戳圆框', '邮票方框', '半框阅读镜', '落日星镜', '火漆圆框', '邮包方框'],
    face: ['邮票脸贴', '邮戳印', '纸胶布贴', '蝴蝶结贴', '航空邮戳', '蜡封印章'],
  },
  diandian: {
    hat: ['布丁纸盖', '小伞签', '糖霜雪帽', '樱桃发夹', '巧克力脆皮帽', '薄荷奶油帽'],
    glasses: ['樱桃圆框', '焦糖方框', '奶盖护目镜', '星形墨镜', '糖霜圆框', '巧克力方框'],
    face: ['双樱桃', '糖粒点点', '肉桂星', '奶油小旗', '焦糖笑脸贴', '薄荷巧克力贴'],
  },
  taitai: {
    hat: ['蘑菇帽', '苔藓花环', '露珠发卡', '小瓢虫', '三叶草发夹', '小蘑菇丛'],
    glasses: ['叶脉圆框', '苔石方框', '露珠墨镜', '老花半框', '藤蔓圆框', '琥珀墨镜'],
    face: ['蕨叶贴', '露珠贴', '小雏菊贴', '苔点贴', '小苔花簇', '白石串'],
  },
  gege: {
    hat: ['别针发带', '纽扣发夹', '缝线扎带', '补丁小帽', '毛线球帽', '顶针小帽'],
    glasses: ['纽扣圆框', '缝线方框', '别针半框', '晚霞星镜', '顶针圆框', '线轴方框'],
    face: ['十字绣小花', '纽扣贴', '线头贴', '蓝花布贴', '布头玫瑰', '纽扣串'],
  },
  lulu: {
    hat: ['耳机头带', '磁带贴纸', '音量旋钮', '随身听背带', '节拍发带', '复古天线'],
    glasses: ['磁带窗墨镜', '转盘圆框', '复古飞行员镜', '夜航星镜', '频谱条墨镜', '薄荷圆框'],
    face: ['珊瑚音符', '薄荷闪电', '音量条', '磁带小方贴', '磁带标签贴', '小音符串'],
  },
};

export const MOODS = [
  { key: 'happy', label: '开心' },
  { key: 'calm', label: '平静' },
  { key: 'sad', label: '难过' },
  { key: 'anxious', label: '焦虑' },
  { key: 'angry', label: '生气' },
  { key: 'tired', label: '疲惫' },
];

export function validAppearance(patch:Record<string,unknown>) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
  const {color,size,characterId,expression} = patch;
  if (color != null && !validColor(color)) return false;
  if (size !== undefined && (typeof size !== 'number' || !Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE)) return false;
  if (characterId !== undefined && !CHARACTERS.some(c => c.id === characterId)) return false;
  if (expression !== undefined && (typeof expression !== 'string' || !['normal','quiet',...faceKeys].includes(expression))) return false;
  return (['hat','glasses','face'] as const).every(k => patch[k] == null || ACCESSORIES[k].some(a => a.id === patch[k]));
}

export function moodLabel(m: string) {
  return MOODS.find((x) => x.key === m)?.label || m;
}

export function characterOf(id?: string | null): Character {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

export function artworkId(id?: string | null) { return characterOf(id).id; }

// Accessories stay with the companion even when its silhouette changes.
const OTHER_KITS: Record<string,string> = {
  jiejie:'taitai', jingjing:'juanjuan', anan:'duoduo', yangyang:'diandian', didi:'lulu', wanwan:'gege',
};
export function kitFor(id?: string | null) {
  return id && NAMES[id] && Object.hasOwn(NAMES,id) ? id : OTHER_KITS[id || ''] || 'duoduo';
}

export function accessoryName(characterId: string, kind: AccessoryKind, id: string) {
  const c = kitFor(characterId);
  const m = /-(\d+)$/.exec(id);
  const index = m ? Math.max(0, Number(m[1]) - 1) : 0;
  return NAMES[c]?.[kind]?.[index] || ACCESSORIES[kind].find((a) => a.id === id)?.name || id;
}

export function normalizeExpression(value?: string | null): Expression {
  if (value === 'normal') return 'neutral';
  if (value === 'quiet') return 'calm';
  return EXPRESSIONS.some((e) => e.key === value) ? (value as Expression) : 'neutral';
}

export function expressionLabel(value?: string | null): string {
  const key = normalizeExpression(value);
  return EXPRESSIONS.find((e) => e.key === key)?.label || '倾听';
}
