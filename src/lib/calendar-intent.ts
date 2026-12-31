import { dayKey } from './app-time';

const day = 86400_000;
export type Period = { start:string; end:string };

function calendarNumber(value:string) {
  if (/^\d+$/.test(value)) return Number(value);
  const digit=(s:string)=>'一二三四五六七八九'.indexOf(s)+1;
  const [tens,ones]=value.split('十');
  return ones===undefined ? digit(tens) : (tens?digit(tens):1)*10+(ones?digit(ones):0);
}

// Parse calendar days in the same UTC+8 calendar as the diary. Never use host-local midnight.
export function calendarPeriod(text:string, future=false, today=dayKey()):Period|undefined {
  text=text.replace(/(\d{1,2}|[一二三四五六七八九十]{1,3})月(?:([一二三四五六七八九十]{1,3})[日号])?/g,
    (_,m,d)=>calendarNumber(m)+'月'+(d?calendarNumber(d)+'日':''));
  const base=Date.parse(today);
  const date=new Date(base);
  const year=date.getUTCFullYear(), month=date.getUTCMonth();
  const key=(ts:number)=>new Date(ts).toISOString().slice(0,10);
  const one=(at:number)=>({start:key(at),end:key(at)});
  const explicit=text.match(/(?:(\d{4})[年./-])?(\d{1,2})(?:月|[./-])(\d{1,2})(?:日|号)?(?!\d)/);
  if (explicit) {
    const [,y,m,d]=explicit;
    let when=Date.UTC(Number(y)||year,Number(m)-1,Number(d));
    if (!y && (future ? when<base : when>base)) when=Date.UTC(year+(future?1:-1),Number(m)-1,Number(d));
    const check=new Date(when);
    if (check.getUTCMonth()+1!==Number(m) || check.getUTCDate()!==Number(d)) return {start:'',end:''};
    return one(when);
  }
  const countDays=text.match(/([一二两三四五六七八九十]|[0-9]{1,3})天(?:以|之)?(前|后)/);
  if (countDays) {
    const n=Number(countDays[1]) || '一二三四五六七八九十'.indexOf(countDays[1].replace('两','二'))+1;
    if (n>0) return one(base+n*day*(countDays[2]==='后'?1:-1));
  }
  const relative=text.match(/(大前|前|昨|今|明|后|大后)(?:天|日|晚|早|夜|下午|上午)/)?.[1];
  if (relative) return one(base+(['大前','前','昨','今','明','后','大后'].indexOf(relative)-3)*day);
  const span=text.match(/(上上|上|这|本|下下|下)?(?:个)?(?:周|星期|礼拜)([一二三四五六日天末])?/);
  if (span && (span[1]||span[2])) {
    const [,word,w]=span;
    const week=word?.startsWith('上') ? -word.length : word?.startsWith('下') ? word.length : 0;
    let monday=base+(week*7-((date.getUTCDay()+6)%7))*day;
    if (!word && !future && w==='末' && monday+5*day>base) monday-=7*day;
    if (!w || w==='末') return {start:key(monday+(w?5:0)*day),end:key(monday+6*day)};
    let ts=monday+'一二三四五六日'.indexOf(w==='天'?'日':w)*day;
    if (!word && (future?ts<base:ts>base)) ts+=(future?7:-7)*day;
    return one(ts);
  }
  const period=text.match(/(?:(上上|上|这|本|下下|下)个?|(?:(\d{4})年)?(\d{1,2}))月/);
  if (period) {
    const [,word,y,m]=period;
    const nth=m?Number(m)-1:month+(word.startsWith('上')?-word.length:word.startsWith('下')?word.length:0);
    if (m && (nth<0 || nth>11)) return {start:'',end:''};
    const yr=y?Number(y):year+(m && (future?nth<month:nth>month)?(future?1:-1):0);
    return {start:key(Date.UTC(yr,nth,1)),end:key(Date.UTC(yr,nth+1,1)-day)};
  }
  const recent=text.match(/(?:最近|过去|近)([一二三四五六七八九十两]|\d{1,3})天/)?.[1];
  if (recent) {
    const count=Number(recent)||'一二三四五六七八九十'.indexOf(recent.replace('两','二'))+1;
    return {start:key(base-(count-1)*day),end:today};
  }
}
