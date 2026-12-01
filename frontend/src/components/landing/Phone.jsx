import { motion } from 'framer-motion'
import clsx from 'clsx'

/** A realistic phone frame: bezel, dynamic island, status bar. */
export default function Phone({ children, overlay, className, statusDark = false, style, ...motionProps }) {
  return (
    <motion.div
      className={clsx('relative h-[600px] w-[292px] shrink-0 rounded-[52px] bg-slate-900 p-[10px]',
        'shadow-[0_50px_100px_-30px_rgb(15_23_42/0.55),inset_0_0_0_2px_rgb(255_255_255/0.08)]', className)}
      style={{ transformStyle: 'preserve-3d', ...style }}
      {...motionProps}
    >
      <div className="absolute -left-[3px] top-28 h-10 w-[3px] rounded-l bg-slate-700" />
      <div className="absolute -left-[3px] top-44 h-16 w-[3px] rounded-l bg-slate-700" />
      <div className="absolute -right-[3px] top-36 h-20 w-[3px] rounded-r bg-slate-700" />
      <div className="relative h-full w-full overflow-hidden rounded-[42px] bg-white">
        <div className="absolute left-1/2 top-2.5 z-40 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-black" />
        <div className={clsx('absolute inset-x-0 top-0 z-30 flex h-11 items-center justify-between px-7 text-[13px] font-semibold',
          statusDark ? 'text-slate-900' : 'text-white')}>
          <span>9:41</span>
          <span className="flex items-center gap-1">
            <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="1"/><rect x="4.5" y="5" width="3" height="6" rx="1"/><rect x="9" y="2.5" width="3" height="8.5" rx="1"/><rect x="13.5" y="0" width="3" height="11" rx="1"/></svg>
            <svg width="25" height="12" viewBox="0 0 25 12" fill="none"><rect x=".5" y=".5" width="21" height="11" rx="3.5" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="8" rx="2" fill="currentColor"/><rect x="23" y="4" width="1.5" height="4" rx=".75" fill="currentColor" opacity=".4"/></svg>
          </span>
        </div>
        {children}
        <div className="absolute bottom-2 left-1/2 z-40 h-[5px] w-28 -translate-x-1/2 rounded-full bg-slate-900/80" />
      </div>
      {overlay}
    </motion.div>
  )
}
