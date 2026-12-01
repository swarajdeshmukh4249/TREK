import { useRef, useState } from 'react'
import { motion, useAnimationControls } from 'framer-motion'

/** Press and hold for 1.5 s to send an SOS (prevents accidental taps). */
export default function SosButton({ onTrigger, disabled }) {
  const controls = useAnimationControls()
  const timer = useRef(null)
  const [state, setState] = useState('idle') // idle | holding | sending | sent

  const start = () => {
    if (disabled || state === 'sending') return
    setState('holding')
    controls.start({ strokeDashoffset: 0, transition: { duration: 1.5, ease: 'linear' } })
    timer.current = setTimeout(async () => {
      setState('sending')
      try { await onTrigger(); setState('sent') } catch { setState('idle') }
      controls.set({ strokeDashoffset: 339 })
    }, 1500)
  }
  const cancel = () => {
    if (state !== 'holding') return
    clearTimeout(timer.current)
    setState('idle')
    controls.start({ strokeDashoffset: 339, transition: { duration: 0.25 } })
  }

  return (
    <div className="flex flex-col items-center">
      <motion.button type="button" disabled={disabled}
        onPointerDown={start} onPointerUp={cancel} onPointerLeave={cancel}
        whileTap={{ scale: 0.94 }} animate={state === 'idle' ? { scale: [1, 1.04, 1] } : {}}
        transition={state === 'idle' ? { repeat: Infinity, duration: 2 } : {}}
        className="relative grid h-32 w-32 select-none place-items-center rounded-full bg-gradient-to-br from-rose-500 to-rose-700 text-white shadow-[0_20px_40px_-12px_rgb(225_29_72/0.7)] disabled:opacity-50"
        aria-label="Hold to send SOS">
        <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
          <circle cx="60" cy="60" r="54" stroke="rgb(255 255 255 / .25)" strokeWidth="6" fill="none" />
          <motion.circle cx="60" cy="60" r="54" stroke="white" strokeWidth="6" fill="none" strokeLinecap="round"
            strokeDasharray="339" initial={{ strokeDashoffset: 339 }} animate={controls} />
        </svg>
        <span className="text-center">
          <span className="block text-3xl font-black tracking-wide">SOS</span>
          <span className="block text-[11px] font-semibold opacity-80">
            {state === 'holding' ? 'keep holding…' : state === 'sending' ? 'sending…' : state === 'sent' ? 'sent ✓' : 'hold 1.5 s'}
          </span>
        </span>
      </motion.button>
    </div>
  )
}
