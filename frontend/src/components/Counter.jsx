import { useEffect, useRef, useState } from 'react'
import { animate, useInView } from 'framer-motion'

/** Counts up from 0 when scrolled into view. */
export default function Counter({ value, decimals = 0, duration = 1.6, suffix = '' }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!inView || value == null) return
    const c = animate(0, Number(value), { duration, ease: [0.16, 1, 0.3, 1], onUpdate: setShown })
    return () => c.stop()
  }, [inView, value, duration])
  return <span ref={ref}>{value == null ? '—' : shown.toLocaleString('en-IN', { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}{suffix}</span>
}
