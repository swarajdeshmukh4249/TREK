import { createContext, useCallback, useContext, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import clsx from 'clsx'

const ToastContext = createContext(() => {})
let nextId = 1

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback((toast) => {
    const id = nextId++
    setToasts((t) => [...t.slice(-4), { id, tone: 'info', ...toast }])
    setTimeout(() => dismiss(id), toast.duration ?? 5000)
  }, [dismiss])

  const icons = { success: CheckCircle2, error: AlertTriangle, critical: AlertTriangle, info: Info }
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[2000] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const Icon = icons[t.tone] ?? Info
            return (
              <motion.div key={t.id} layout initial={{ opacity: 0, x: 60, scale: 0.9 }} animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 60, scale: 0.9 }} transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                className={clsx('pointer-events-auto flex items-start gap-3 rounded-2xl border bg-white p-3.5 shadow-[var(--shadow-lift)]',
                  t.tone === 'critical' ? 'border-rose-200 ring-2 ring-rose-100' : 'border-line')}>
                <Icon size={18} className={clsx('mt-0.5 shrink-0', { success: 'text-emerald-600', error: 'text-rose-600', critical: 'text-rose-600', info: 'text-sky-600' }[t.tone])} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">{t.title}</p>
                  {t.body && <p className="mt-0.5 text-slate-500">{t.body}</p>}
                </div>
                <button onClick={() => dismiss(t.id)} className="text-slate-400 hover:text-slate-700" aria-label="Dismiss"><X size={16} /></button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
