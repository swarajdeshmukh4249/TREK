import { motion } from 'framer-motion'

const COLORS = { green: '#10b981', amber: '#f59e0b', red: '#ef4444' }

/** Semicircle gauge 0-100 with an animated needle arc. */
export default function RiskGauge({ score = 0, band = 'green', size = 200 }) {
  const r = 80, c = Math.PI * r
  const pct = Math.min(100, Math.max(0, score)) / 100
  return (
    <div className="relative mx-auto" style={{ width: size, height: size * 0.62 }}>
      <svg viewBox="0 0 200 120" className="h-full w-full">
        <path d="M20 110 A80 80 0 0 1 180 110" stroke="#e2e8f0" strokeWidth="16" fill="none" strokeLinecap="round" />
        <motion.path d="M20 110 A80 80 0 0 1 180 110" stroke={COLORS[band]} strokeWidth="16" fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ type: 'spring', stiffness: 50, damping: 14 }} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <motion.p key={score} initial={{ scale: 1.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-4xl font-extrabold" style={{ color: COLORS[band] }}>{score}</motion.p>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{band} risk</p>
      </div>
    </div>
  )
}
