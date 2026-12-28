import type { BadgeTone } from '../../components/ny-ui/index.ts'

/** The score as a ring in its verdict's colour. Decorative: the text beside it (or the card's name) says the same. */
export function ScoreRing({ score, tone, large }: { score: number; tone: BadgeTone; large?: boolean }) {
  return <span className="ny-idea-ring" data-tone={tone} data-large={large || undefined} aria-hidden="true">
    <svg viewBox="0 0 44 44">
      <circle className="ny-idea-ring-track" cx="22" cy="22" r="19" pathLength="100"/>
      {score > 0 && <circle className="ny-idea-ring-value" cx="22" cy="22" r="19" pathLength="100" strokeDasharray={`${score} 100`}/>}
    </svg>
    <span className="ny-num">{score}</span>
  </span>
}
