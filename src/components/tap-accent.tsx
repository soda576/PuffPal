// The shapes appear only on an intentional tap. Keep them outside the face and accessories.
export function TapAccent({ art }: { art: string }) {
  return (
    <svg className={'tap-accent accent-' + art} viewBox="0 0 62 56" aria-hidden="true"
      strokeLinecap="round" strokeLinejoin="round" fill="none" strokeWidth="2.3">
      {art === 'duoduo' && <>
        <path className="bloom" fill="#ffcf6c" d="M25 8Q28 23 40 24Q28 27 26 40Q22 27 10 26Q23 23 25 8" />
        <path className="bloom late" fill="#8fbbdf" d="M45 3Q46 11 54 12Q46 14 45 21Q43 14 36 12Q43 11 45 3" />
        <circle className="bloom late" cx="42" cy="33" r="3.4" fill="#f1a55e" />
      </>}
      {art === 'juanjuan' && <>
        <path d="M4 42C25 53 26 28 17 33S24 50 37 25" stroke="#d3966d" strokeDasharray="3 5" />
        <g className="plane" stroke="#cd8658">
          <path fill="#ffebcb" d="M14 18L54 5L41 37L31 26L25 32L24 23Z"/>
          <path fill="#f3be8b" d="M25 32L24 23L54 5L31 26Z"/>
        </g>
      </>}
      {art === 'diandian' && <g fill="#e89a45">
        <path className="bloom" d="M7 27C11 3 27 0 22 14Q20 19 7 27" />
        <path className="bloom late" d="M21 31C37 13 48 19 40 27Q35 32 21 31" fill="#ffc853"/>
        <circle className="bloom late" r="4" cx="47" cy="12" />
      </g>}
      {art === 'taitai' && <g className="sprout">
        <path fill="#99b555" d="M23 34Q18 10 51 7Q49 35 23 34" />
        <path fill="#bed480" d="M20 40Q-1 37 4 20Q21 22 20 40" />
        <path d="M15 49Q27 28 41 18M20 40L11 29" stroke="#738948"/>
      </g>}
      {art === 'gege' && <g className="bloom">
        <path fill="#ef8373" d="M31 19C37 -2 68 16 30 45C-10 29 9 3 25 15Z"/>
        <path d="M31 24C44 4 54 25 30 40C-2 25 18 10 28 23" stroke="#ffdfce" strokeDasharray="3 4" strokeWidth="1.6"/>
      </g>}
      {art === 'lulu' && <g stroke="#c27ba4" strokeWidth="4">
        <path className="bloom" d="M10 21Q18 27 11 34" />
        <path className="bloom mid" d="M20 14Q34 25 23 39" stroke="#d39771" />
        <path className="bloom late" d="M30 7Q51 24 35 45" />
      </g>}
      {art === 'jingjing' && <g className="bloom" fill="#88aef4">
        <path d="M22 8L35 24L22 40L9 24Z"/><path d="M44 6L51 15L44 24L37 15Z" fill="#bed5ff"/>
      </g>}
      {art === 'jiejie' && <g className="bloom" fill="#ef94a7">
        <path d="M29 17C14 -1 1 20 29 40C59 18 42 3 29 17Z"/>
        <circle cx="49" cy="9" r="4" fill="#ffbd8e"/>
      </g>}
      {art === 'anan' && <g className="bloom" stroke="#479d9b" strokeWidth="5">
        <path d="M8 28L19 38L43 15"/><path d="M41 34L46 38L54 28" stroke="#90d4c6" strokeWidth="3"/>
      </g>}
      {art === 'yangyang' && <g stroke="#f99f58" strokeWidth="5">
        <path className="bloom" d="M12 24L21 6"/><path className="bloom mid" d="M24 30L44 14"/>
        <path className="bloom late" d="M31 41L51 36"/>
      </g>}
      {art === 'didi' && <g className="bloom" stroke="#66beeb">
        <circle cx="24" cy="29" r="14"/><circle cx="46" cy="11" r="6"/><path d="M16 27Q17 22 21 21"/>
      </g>}
      {art === 'wanwan' && <g className="bloom" stroke="#99ae61" strokeWidth="3">
        <path d="M12 23H27L12 39H27"/><path d="M33 10H44L33 21H44"/>
      </g>}
    </svg>
  );
}
