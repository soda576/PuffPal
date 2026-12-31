import { getDb } from './db';

// Each stage needs both enough completed replies and another distinct Beijing day.
const stages=[{name:'初次相识',turns:1},{name:'渐渐熟悉',turns:5},{name:'默契伙伴',turns:12}];
type Moment={id:string;sessionId:string;ts:number;stage:string};

export function bondFor(petId:string,withMoments=false) {
  const db=getDb();
  const daily=db.prepare(`
    SELECT (created_at+28800000)/86400000 AS day, COUNT(*) AS n,
      MIN(created_at) AS first,MAX(created_at) AS last,
      SUM((created_at/3600000+8)%24 BETWEEN 5 AND 11) AS morning,
      SUM((created_at/3600000+8)%24 BETWEEN 12 AND 17) AS afternoon
    FROM messages m WHERE m.role='assistant' AND m.session_id IN (SELECT id FROM sessions WHERE pet_id=?)
    GROUP BY day ORDER BY day`).all(petId) as {n:number;first:number;last:number;morning:number;afternoon:number}[];
  const days=daily.length;
  const moments:Moment[]=[];
  let turns=0,morning=0,afternoon=0,reached=0;
  for(const [index,d] of daily.entries()) {
    while(reached<stages.length && index>=reached && turns+d.n>=stages[reached].turns) {
      const stage=stages[reached++];
      if (!withMoments) continue;
      // Limit the ordered lookup to this one day. The target may be its first turn.
      const row=db.prepare(`SELECT id,session_id AS sessionId,created_at AS ts FROM messages
        WHERE role='assistant' AND created_at BETWEEN ? AND ?
          AND session_id IN (SELECT id FROM sessions WHERE pet_id=?)
        ORDER BY created_at,rowid LIMIT 1 OFFSET ?`)
        .get(d.first,d.last,petId,Math.max(0,stage.turns-turns-1)) as Omit<Moment,'stage'>;
      moments.push({...row,stage:stage.name});
    }
    turns+=d.n;
    morning+=d.morning;
    afternoon+=d.afternoon;
  }
  const level=Math.max(0,reached-1);
  const periods=[morning,afternoon,turns-morning-afternoon];
  const usual=days<3?'':['上午','下午','晚上'][periods.findIndex(n=>n>turns/2)] || '';
  return {turns,days,first:daily[0]?.first??null,last:daily.at(-1)?.last??null,
    level,usual,stage:stages[level].name,moments};
}

export type Bond=ReturnType<typeof bondFor>;
