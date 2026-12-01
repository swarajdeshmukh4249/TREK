import clsx from 'clsx'
import { titleCase } from '../lib/format'

const RISK = { green: 'bg-emerald-50 text-emerald-700 ring-emerald-200', amber: 'bg-amber-50 text-amber-700 ring-amber-200', red: 'bg-rose-50 text-rose-700 ring-rose-200' }
export function RiskBadge({ band, score }) {
  return (
    <span className={clsx('chip ring-1', RISK[band] ?? RISK.green)}>
      <span className={clsx('h-1.5 w-1.5 rounded-full', band === 'red' ? 'bg-rose-500 animate-pulse' : band === 'amber' ? 'bg-amber-500' : 'bg-emerald-500')} />
      {score != null ? score : titleCase(band)}
    </span>
  )
}

const DIFF = { easy: 'bg-emerald-50 text-emerald-700', moderate: 'bg-sky-50 text-sky-700', difficult: 'bg-amber-50 text-amber-700', extreme: 'bg-rose-50 text-rose-700' }
export const DifficultyBadge = ({ value }) => <span className={clsx('chip capitalize', DIFF[value])}>{value}</span>

const GRADE = { A: 'bg-emerald-600', B: 'bg-sky-600', C: 'bg-amber-500', D: 'bg-rose-600', 'N/A': 'bg-slate-400' }
export const GradeBadge = ({ grade }) => (
  <span className={clsx('chip text-white', GRADE[grade] ?? GRADE['N/A'])}>Safety {grade ?? 'N/A'}</span>
)

const STATUS = {
  open: 'bg-rose-50 text-rose-700', dispatched: 'bg-blue-50 text-blue-700', en_route: 'bg-indigo-50 text-indigo-700',
  on_scene: 'bg-violet-50 text-violet-700', resolved: 'bg-emerald-50 text-emerald-700', false_alarm: 'bg-slate-100 text-slate-600',
  confirmed: 'bg-emerald-50 text-emerald-700', cancelled: 'bg-slate-100 text-slate-500', completed: 'bg-sky-50 text-sky-700',
  scheduled: 'bg-sky-50 text-sky-700', ongoing: 'bg-amber-50 text-amber-700',
}
export const StatusBadge = ({ status }) => <span className={clsx('chip', STATUS[status] ?? 'bg-slate-100')}>{titleCase(status)}</span>

const SEV = { critical: 'bg-rose-600 text-white', warning: 'bg-amber-100 text-amber-800', info: 'bg-slate-100 text-slate-600' }
export const SeverityBadge = ({ severity }) => <span className={clsx('chip', SEV[severity])}>{titleCase(severity)}</span>

export const INCIDENT_EMOJI = { sos: '🆘', overdue: '⏰', off_route: '🧭', medical: '🫁', weather: '⛈️', signal_lost: '📵' }
