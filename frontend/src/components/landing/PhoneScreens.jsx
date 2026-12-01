import { motion } from 'framer-motion'
import { Check, ChevronRight, HeartPulse, MapPin, Phone as PhoneIcon, Search, ShieldCheck, Siren, Wind } from 'lucide-react'
import PhoneMap from './PhoneMap'
import { PHOTOS } from '../../lib/photos'

const pop = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 } }
const stagger = (i) => ({ ...pop, transition: { delay: 0.08 * i + 0.1, type: 'spring', stiffness: 260, damping: 24 } })

function Sheet({ children, className = '' }) {
  return (
    <motion.div initial={{ y: 60 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 26 }}
      className={`absolute inset-x-0 bottom-0 z-20 rounded-t-[26px] bg-white px-4 pb-8 pt-3 shadow-[0_-10px_30px_rgb(0_0_0/0.15)] ${className}`}>
      <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-slate-200" />
      {children}
    </motion.div>
  )
}

/* 1 — PLAN: pick a trail */
export function ScreenPick() {
  const treks = [
    { name: 'Kalsubai Peak', region: 'Sahyadri · 1,646 m', grade: 'A', photo: PHOTOS.kalsubai.src },
    { name: 'Kedarkantha', region: 'Garhwal · 3,810 m', grade: 'B', photo: PHOTOS.kedarkanthaCamp.src },
    { name: 'Triund Ridge', region: 'Dhauladhar · 2,850 m', grade: 'B', photo: PHOTOS.triundCamp.src },
  ]
  return (
    <div className="h-full bg-[#fbf7f2] px-4 pt-14">
      <p className="text-[11px] font-semibold text-slate-400">Good morning, Aditi</p>
      <h4 className="text-xl font-bold">Find your trail</h4>
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs text-slate-400 shadow-sm">
        <Search size={14} /> Search treks, regions…
      </div>
      <div className="mt-3 flex gap-1.5 text-[10px] font-semibold">
        {['All', 'Easy', 'Moderate', 'Snow'].map((c, i) => (
          <span key={c} className={`rounded-full px-2.5 py-1 ${i === 0 ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'}`}>{c}</span>
        ))}
      </div>
      <div className="mt-3 space-y-2.5">
        {treks.map((t, i) => (
          <motion.div key={t.name} {...stagger(i)} className="flex items-center gap-3 rounded-2xl bg-white p-2 shadow-sm">
            <img src={t.photo} alt="" className="h-14 w-14 rounded-xl object-cover" loading="lazy" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{t.name}</p>
              <p className="text-[10px] text-slate-500">{t.region}</p>
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                <ShieldCheck size={9} /> Safety grade {t.grade}
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-300" />
          </motion.div>
        ))}
      </div>
    </div>
  )
}

/* 2 — PLAN: safety profile */
export function ScreenProfile() {
  return (
    <div className="relative h-full">
      <img src={PHOTOS.kedarkanthaPeak.src} alt="" className="absolute inset-x-0 top-0 h-48 w-full object-cover" />
      <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-black/40 to-transparent" />
      <Sheet className="top-36">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-violet-600 text-sm font-bold text-white">AK</div>
          <div>
            <p className="text-sm font-bold">Aditi Kulkarni</p>
            <p className="text-[10px] text-slate-500">Kedarkantha · 4 Dec</p>
          </div>
          <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Ready</span>
        </div>
        <p className="mt-4 text-[10px] font-bold uppercase tracking-wider text-slate-400">Medical</p>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {[['Blood', 'B+'], ['Resting SpO2', '97%'], ['Asthma', 'Inhaler']].map(([k, v], i) => (
            <motion.div key={k} {...stagger(i)} className="rounded-xl bg-slate-50 px-2 py-1.5">
              <p className="text-[8px] text-slate-400">{k}</p><p className="text-xs font-bold">{v}</p>
            </motion.div>
          ))}
        </div>
        <p className="mt-4 text-[10px] font-bold uppercase tracking-wider text-slate-400">Emergency contacts</p>
        {[['Sunita Kulkarni', 'Mother · primary'], ['Rahul Kulkarni', 'Brother']].map(([n, r], i) => (
          <motion.div key={n} {...stagger(i + 3)} className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-100 px-2.5 py-2">
            <div className="grid h-7 w-7 place-items-center rounded-full bg-sunrise-100 text-sunrise-600"><PhoneIcon size={12} /></div>
            <div><p className="text-[11px] font-semibold">{n}</p><p className="text-[9px] text-slate-500">{r}</p></div>
          </motion.div>
        ))}
        <motion.div {...stagger(6)} className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 py-2.5 text-xs font-bold text-white">
          <ShieldCheck size={14} /> Book my seat
        </motion.div>
      </Sheet>
    </div>
  )
}

/* 3 — TRACK: live map */
export function ScreenLive() {
  return (
    <div className="relative h-full">
      <PhoneMap mode="live" doneUpTo={2} height="64%" />
      <div className="absolute inset-x-0 top-12 z-[600] text-center text-white drop-shadow">
        <p className="text-[10px] font-semibold opacity-90">● LIVE · 9 trekkers</p>
        <p className="text-sm font-bold">Kalsubai Peak</p>
      </div>
      <Sheet>
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-bold">Ladders → Tea stall</p>
          <p className="text-[10px] font-semibold text-emerald-600">On schedule</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <motion.div className="h-full rounded-full bg-brand-500" initial={{ width: '20%' }} animate={{ width: '62%' }} transition={{ duration: 1.4 }} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {[[HeartPulse, '112', 'bpm', 'text-rose-500'], [Wind, '96%', 'SpO2', 'text-sky-500'], [MapPin, '1,402', 'm alt', 'text-amber-500']].map(([Icon, v, k, c], i) => (
            <motion.div key={k} {...stagger(i)} className="rounded-xl bg-slate-50 px-2 py-2">
              <Icon size={13} className={c} /><p className="mt-1 text-sm font-bold">{v}</p><p className="text-[9px] text-slate-400">{k}</p>
            </motion.div>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

/* 4 — TRACK: checkpoint check-ins */
export function ScreenCheckin() {
  const cps = [['Bari Village', '06:02'], ['Hanuman Temple', '06:41'], ['First Iron Ladder', '07:44'], ['Well & Tea Stalls', '08:31'], ['Kalsubai Summit', 'now']]
  return (
    <div className="relative h-full">
      <PhoneMap mode="live" doneUpTo={4} height="46%" />
      <Sheet className="top-[38%]">
        <p className="text-sm font-bold">Check-ins</p>
        <div className="mt-2 space-y-0">
          {cps.map(([n, t], i) => (
            <motion.div key={n} {...stagger(i)} className="relative flex items-center gap-2.5 py-1.5">
              {i < cps.length - 1 && <div className="absolute left-[10px] top-6 h-full w-0.5 bg-emerald-200" />}
              <div className={`z-10 grid h-[22px] w-[22px] place-items-center rounded-full ${i === 4 ? 'bg-sunrise-500' : 'bg-brand-500'} text-white`}>
                <Check size={12} strokeWidth={3} />
              </div>
              <p className={`flex-1 text-[12px] ${i === 4 ? 'font-bold' : 'font-medium'}`}>{n}</p>
              <p className="text-[10px] text-slate-400">{t}</p>
            </motion.div>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

/* 5 — RESCUE: risk detected */
export function ScreenAlert() {
  return (
    <div className="h-full bg-gradient-to-b from-rose-50 to-white px-4 pt-14">
      <p className="text-[11px] font-semibold text-rose-500">Safety status</p>
      <h4 className="text-xl font-bold">Something's not right</h4>
      <div className="relative mx-auto mt-4 grid h-36 w-36 place-items-center">
        <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
          <circle cx="60" cy="60" r="50" stroke="#fde2e2" strokeWidth="12" fill="none" />
          <motion.circle cx="60" cy="60" r="50" stroke="#ef4444" strokeWidth="12" fill="none" strokeLinecap="round"
            strokeDasharray={314} initial={{ strokeDashoffset: 314 }} animate={{ strokeDashoffset: 314 * 0.28 }} transition={{ duration: 1.4, ease: 'easeOut' }} />
        </svg>
        <div className="text-center"><p className="text-4xl font-extrabold text-rose-600">72</p><p className="text-[10px] font-bold uppercase text-rose-400">Red risk</p></div>
      </div>
      <div className="mt-3 space-y-1.5">
        {['Overdue at Juda Ka Talab by 14 min', 'SpO2 low (86%) at 2,780 m', '420 m off the planned route'].map((r, i) => (
          <motion.div key={r} {...stagger(i)} className="rounded-xl bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 shadow-sm">⚠️ {r}</motion.div>
        ))}
      </div>
      <motion.div className="mx-auto mt-4 grid h-16 w-16 place-items-center rounded-full bg-rose-600 text-xs font-extrabold text-white shadow-[0_0_0_10px_rgb(244_63_94/0.15)]"
        animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 1.6 }}>SOS</motion.div>
    </div>
  )
}

/* 6 — RESCUE: team on the way */
export function ScreenRescue() {
  return (
    <div className="relative h-full">
      <PhoneMap mode="rescue" height="58%" />
      <div className="absolute inset-x-0 top-12 z-[600] text-center text-white drop-shadow">
        <p className="text-sm font-bold">Help is on the way</p>
      </div>
      <Sheet>
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white"><Siren size={18} /></div>
          <div className="flex-1"><p className="text-[13px] font-bold">Sankri Alpine Rescue</p><p className="text-[10px] text-slate-500">4.1 km away · 10 members</p></div>
          <div className="text-right"><p className="text-lg font-extrabold text-blue-600">24</p><p className="-mt-1 text-[9px] text-slate-400">min ETA</p></div>
        </div>
        <div className="mt-3 space-y-1.5 text-[11px]">
          {[['Alert raised automatically', '10:02'], ['Mother notified by SMS', '10:04'], ['Team dispatched', '10:07']].map(([e, t], i) => (
            <motion.div key={e} {...stagger(i)} className="flex justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
              <span className="font-medium">{e}</span><span className="text-slate-400">{t}</span>
            </motion.div>
          ))}
        </div>
      </Sheet>
    </div>
  )
}
