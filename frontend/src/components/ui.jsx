import { motion } from 'framer-motion'
import clsx from 'clsx'

export function Page({ children, className }) {
  return (
    <motion.main initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} className={clsx('mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6', className)}>
      {children}
    </motion.main>
  )
}

export function Reveal({ children, delay = 0, className, y = 24 }) {
  return (
    <motion.div initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
      transition={{ delay, duration: 0.55, ease: [0.16, 1, 0.3, 1] }} className={className}>
      {children}
    </motion.div>
  )
}

export function Spinner({ className }) {
  return <span className={clsx('inline-block h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600', className)} />
}

export function Loading({ label = 'Loading' }) {
  return <div className="grid place-items-center py-24 text-sm text-slate-500"><Spinner className="mb-3 h-8 w-8" />{label}…</div>
}

export function Empty({ icon: Icon, title, body, action }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-14 text-center">
      {Icon && <Icon className="mb-3 text-slate-300" size={36} />}
      <p className="font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-slate-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorNote({ error }) {
  if (!error) return null
  return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error.message ?? String(error)}</div>
}
