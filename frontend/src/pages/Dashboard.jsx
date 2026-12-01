import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Backpack, Battery, Check, CheckCircle2, Compass, HeartPulse, MapPin, Mountain, ShieldAlert, Wind } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { RiskBadge, StatusBadge } from '../components/badges'
import { BaseMap, checkpointIcon, FitBounds, trekkerIcon } from '../components/maps'
import RiskGauge from '../components/RiskGauge'
import SosButton from '../components/SosButton'
import { useToast } from '../components/Toast'
import { Empty, Loading, Page, Reveal } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { fmtDate, fmtTime, timeAgo, titleCase } from '../lib/format'
import { useApi, useLiveEvents } from '../lib/hooks'
import { TREK_PHOTO } from '../lib/photos'

export default function Dashboard() {
  const { user } = useAuth()
  const active = useApi('/me/active', { intervalMs: 5000 })
  const bookings = useApi('/me/bookings')
  useLiveEvents(() => active.reload())

  if (active.loading) return <Page><Loading label="Loading your trek" /></Page>
  return (
    <Page>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <p className="font-marker text-xl text-sunrise-600">namaste, {user?.name?.split(' ')[0]}</p>
        <h1 className="text-4xl font-extrabold">{active.data ? 'You are on the trail' : 'Your treks'}</h1>
      </motion.div>
      {!user?.ready_to_book && (
        <Reveal className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-800"><ShieldAlert size={18} /> Complete your safety profile (medical info + emergency contact) before you can book.</p>
          <Link to="/profile" className="btn-accent">Complete profile</Link>
        </Reveal>
      )}
      {active.data ? <LiveTrek data={active.data} reload={active.reload} /> : <NoActiveTrek bookings={bookings.data} />}
    </Page>
  )
}

function LiveTrek({ data, reload }) {
  const toast = useToast()
  const { booking: b, checkpoints, open_incidents: incidents } = data
  const [busy, setBusy] = useState(false)
  const next = checkpoints.find((c) => !c.checked_in_at)
  const done = checkpoints.filter((c) => c.checked_in_at).length
  const route = useMemo(() => checkpoints.map((c) => [c.lat, c.lng]), [checkpoints])
  const me = b.last_lat != null ? [b.last_lat, b.last_lng] : null
  const late = next && new Date(next.expected_at) < new Date()

  const checkIn = async () => {
    setBusy(true)
    try {
      await api(`/bookings/${b.booking_id}/checkins`, { method: 'POST', body: { checkpoint_id: next.checkpoint_id, lat: b.last_lat, lng: b.last_lng } })
      toast({ tone: 'success', title: next.is_summit ? '🏔️ Summit reached!' : `Checked in at ${next.name}`, body: 'Your guide and the control room can see it.' })
      reload()
    } catch (e) { toast({ tone: 'error', title: 'Check-in failed', body: e.message }) } finally { setBusy(false) }
  }
  const sos = async () => {
    try {
      await api(`/bookings/${b.booking_id}/sos`, { method: 'POST', body: { message: 'SOS pressed in the app' } })
      toast({ tone: 'critical', title: 'SOS sent', body: 'The control room has your location and medical card. Stay where you are.', duration: 9000 })
      reload()
    } catch (e) { toast({ tone: 'error', title: 'SOS failed. Call 112.', body: e.message }); throw e }
  }

  return (
    <div className="mt-8 space-y-6">
      <AnimatePresence>
        {incidents.length > 0 && (
          <motion.div initial={{ opacity: 0, y: -10, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
            <p className="flex items-center gap-2 font-bold text-rose-700"><ShieldAlert size={18} /> The control room is responding</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {incidents.map((i) => <span key={i.incident_id} className="chip bg-white text-rose-700 ring-1 ring-rose-200">{titleCase(i.type)} · <StatusBadge status={i.status} /></span>)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Reveal className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <div><p className="font-bold">{b.trek_name}</p><p className="text-xs text-slate-500">Guide {b.guide_name} · started {fmtTime(b.start_time)}</p></div>
            <span className="chip bg-emerald-50 text-emerald-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live · {timeAgo(b.last_ping_at)}</span>
          </div>
          <div className="h-[420px]">
            <BaseMap>
              <FitBounds points={[...route, me]} fitKey={b.booking_id} />
              <Polyline positions={route} pathOptions={{ color: '#059669', weight: 4, dashArray: '2 9', lineCap: 'round', className: 'route-march' }} />
              {checkpoints.map((c) => (
                <Marker key={c.checkpoint_id} position={[c.lat, c.lng]} icon={checkpointIcon(c.seq_no, { done: !!c.checked_in_at, summit: c.is_summit })}>
                  <Tooltip direction="top" offset={[0, -10]}>{c.name}</Tooltip>
                </Marker>
              ))}
              {me && <Marker position={me} icon={trekkerIcon(b.risk_band, { me: true })}><Tooltip permanent direction="right" offset={[12, 0]}>You</Tooltip></Marker>}
            </BaseMap>
          </div>
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
            {[[HeartPulse, b.last_heart_rate ?? '—', 'bpm', 'text-rose-500'], [Wind, b.last_spo2 ? `${b.last_spo2}%` : '—', 'SpO2', 'text-sky-500'],
              [Mountain, b.last_altitude_m?.toLocaleString('en-IN') ?? '—', 'm altitude', 'text-amber-500'], [MapPin, `${done}/${checkpoints.length}`, 'checkpoints', 'text-brand-600']].map(([Icon, v, k, c]) => (
              <div key={k} className="bg-white px-5 py-4">
                <Icon size={16} className={c} />
                <motion.p key={String(v)} initial={{ opacity: 0.3, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-1 text-2xl font-extrabold">{v}</motion.p>
                <p className="text-xs text-slate-500">{k}</p>
              </div>
            ))}
          </div>
        </Reveal>

        <div className="space-y-6">
          <Reveal className="card p-5 text-center">
            <p className="text-sm font-bold">Your safety score</p>
            <div className="mt-3"><RiskGauge score={b.risk_score ?? 0} band={b.risk_band ?? 'green'} /></div>
            <div className="mt-3 space-y-1.5 text-left">
              {(b.risk_reasons ?? []).length ? b.risk_reasons.map((r) => (
                <p key={r} className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">⚠️ {r}</p>
              )) : <p className="text-center text-xs text-emerald-600">All signals normal. Enjoy the trail!</p>}
            </div>
          </Reveal>
          <Reveal className="card p-5">
            {next ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Next checkpoint</p>
                <p className="mt-1 text-xl font-extrabold">{next.name}</p>
                <p className={`text-sm ${late ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>Expected {fmtTime(next.expected_at)}{late ? ' · you are running late' : ''}</p>
                <button onClick={checkIn} disabled={busy} className="btn-primary mt-4 w-full py-3"><Check size={16} /> I've reached {next.name}</button>
              </>
            ) : <p className="flex items-center gap-2 font-bold text-brand-700"><CheckCircle2 /> All checkpoints done. Great trek!</p>}
          </Reveal>
          <Reveal className="card p-5">
            <p className="mb-4 text-center text-sm font-bold">In trouble? Hold the button.</p>
            <SosButton onTrigger={sos} />
            <p className="mt-4 text-center text-xs text-slate-500">Sends your live location, blood group and medical notes to the control room and your guide.</p>
          </Reveal>
        </div>
      </div>

      <Reveal className="card p-5">
        <p className="font-bold">Progress</p>
        <div className="mt-4 flex items-start overflow-x-auto pb-2">
          {checkpoints.map((c, i) => (
            <div key={c.checkpoint_id} className="flex min-w-[120px] flex-1 flex-col items-center text-center">
              <div className="flex w-full items-center">
                <div className={`h-1 flex-1 ${i === 0 ? 'opacity-0' : c.checked_in_at ? 'bg-brand-500' : 'bg-slate-200'}`} />
                <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.08, type: 'spring' }}
                  className={`grid h-9 w-9 place-items-center rounded-full text-sm font-bold ${c.checked_in_at ? 'bg-brand-600 text-white' : c === next ? 'bg-sunrise-100 text-sunrise-600 ring-4 ring-sunrise-100' : 'bg-slate-100 text-slate-400'}`}>
                  {c.checked_in_at ? <Check size={16} /> : c.seq_no}
                </motion.div>
                <div className={`h-1 flex-1 ${i === checkpoints.length - 1 ? 'opacity-0' : checkpoints[i + 1]?.checked_in_at ? 'bg-brand-500' : 'bg-slate-200'}`} />
              </div>
              <p className="mt-2 px-1 text-xs font-semibold">{c.name}</p>
              <p className="text-[11px] text-slate-400">{c.checked_in_at ? `✓ ${fmtTime(c.checked_in_at)}` : `due ${fmtTime(c.expected_at)}`}</p>
            </div>
          ))}
        </div>
      </Reveal>
    </div>
  )
}

function NoActiveTrek({ bookings }) {
  const upcoming = (bookings ?? []).filter((b) => b.status === 'confirmed' && b.batch_status === 'scheduled')
  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-2">
      <Reveal className="card overflow-hidden lg:col-span-2">
        <div className="grid items-center gap-6 p-6 sm:grid-cols-[1fr_auto]">
          <div><p className="text-lg font-bold">You're not on a trail right now.</p><p className="text-sm text-slate-500">When your batch starts, this page turns into a live map with check-ins and an SOS button.</p></div>
          <Link to="/treks" className="btn-primary"><Compass size={16} /> Explore treks</Link>
        </div>
      </Reveal>
      <div className="lg:col-span-2">
        <h2 className="mb-3 text-xl font-extrabold">Upcoming</h2>
        {upcoming.length ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {upcoming.map((b, i) => <TripCard key={b.booking_id} b={b} i={i} />)}
          </div>
        ) : <Empty icon={Backpack} title="No upcoming treks" body="Book a batch and it will show up here." action={<Link to="/treks" className="btn-ghost">Browse treks</Link>} />}
      </div>
    </div>
  )
}

export function TripCard({ b, i, action }) {
  const photo = TREK_PHOTO[b.slug]
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card flex overflow-hidden">
      {photo && <img src={photo.src} alt="" className="w-32 shrink-0 object-cover" loading="lazy" />}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2"><p className="font-bold">{b.trek_name}</p><StatusBadge status={b.status} /></div>
        <p className="text-sm text-slate-500">{fmtDate(b.start_time)} · {b.guide_name}</p>
        <p className="mt-1 text-xs text-slate-400"><Battery size={11} className="inline" /> {b.checkins}/{b.total_checkpoints} check-ins</p>
        {action && <div className="mt-auto pt-3">{action}</div>}
      </div>
    </motion.div>
  )
}
