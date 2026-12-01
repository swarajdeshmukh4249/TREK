import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, ArrowLeft, Check, HeartPulse, Phone, Users } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { DifficultyBadge, RiskBadge, StatusBadge } from '../components/badges'
import { BaseMap, checkpointIcon, FitBounds, trekkerIcon } from '../components/maps'
import { useToast } from '../components/Toast'
import { Empty, Loading, Page, Reveal } from '../components/ui'
import { api } from '../lib/api'
import { fmtDate, fmtTime, timeAgo } from '../lib/format'
import { useApi, useLiveEvents } from '../lib/hooks'
import { TREK_PHOTO } from '../lib/photos'

export function GuideHome() {
  const { data, loading } = useApi('/guide/batches', { intervalMs: 15000 })
  const groups = useMemo(() => ({
    ongoing: (data ?? []).filter((b) => b.status === 'ongoing'),
    scheduled: (data ?? []).filter((b) => b.status === 'scheduled'),
    completed: (data ?? []).filter((b) => b.status === 'completed').slice(0, 6),
  }), [data])
  return (
    <Page>
      <p className="font-marker text-xl text-brand-600">guide portal</p>
      <h1 className="text-4xl font-extrabold">My batches</h1>
      {loading ? <Loading /> : (
        <>
          {[['On the trail now', groups.ongoing], ['Upcoming', groups.scheduled], ['Recently completed', groups.completed]].map(([label, items]) => (
            <section key={label} className="mt-10">
              <h2 className="mb-3 text-lg font-extrabold">{label}</h2>
              {items.length ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((b, i) => <BatchCard key={b.batch_id} b={b} i={i} />)}
                </div>
              ) : <Empty title={`No ${label.toLowerCase()} batches`} />}
            </section>
          ))}
        </>
      )}
    </Page>
  )
}

function BatchCard({ b, i }) {
  const photo = TREK_PHOTO[b.slug]
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -5 }}>
      <Link to={`/guide/batches/${b.batch_id}`} className="block overflow-hidden rounded-3xl border border-line bg-white shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-lift)]">
        <div className="relative h-32">
          {photo && <img src={photo.src} alt="" className="h-full w-full object-cover" loading="lazy" />}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 to-transparent" />
          <div className="absolute bottom-3 left-4 text-white"><p className="text-lg font-extrabold">{b.trek_name}</p><p className="text-xs opacity-80">{fmtDate(b.start_time)}</p></div>
          {b.open_incidents > 0 && <span className="chip absolute right-3 top-3 bg-rose-600 text-white"><AlertTriangle size={12} /> {b.open_incidents} open</span>}
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-sm">
          <span className="flex items-center gap-1.5 text-slate-600"><Users size={14} /> {b.seats_booked}/{b.capacity}</span>
          <span className="flex gap-1.5"><DifficultyBadge value={b.difficulty} /><StatusBadge status={b.status} /></span>
        </div>
      </Link>
    </motion.div>
  )
}

export function GuideBatch() {
  const { id } = useParams()
  const { data, loading, reload } = useApi(`/guide/batches/${id}`, { intervalMs: 6000 })
  const toast = useToast()
  const [selected, setSelected] = useState(null)
  useLiveEvents(() => reload())

  if (loading) return <Page><Loading /></Page>
  if (!data) return <Page><Empty title="Batch not found" /></Page>
  const { batch, roster, checkpoints } = data
  const route = checkpoints.map((c) => [c.lat, c.lng])
  const live = batch.status === 'ongoing'

  const checkIn = async (r) => {
    const next = checkpoints.find((c) => !(r.checked_checkpoints ?? []).includes(c.checkpoint_id))
    if (!next) return
    try { await api(`/bookings/${r.booking_id}/checkins`, { method: 'POST', body: { checkpoint_id: next.checkpoint_id } }); toast({ tone: 'success', title: `${r.full_name} checked in`, body: next.name }); reload() }
    catch (e) { toast({ tone: 'error', title: 'Check-in failed', body: e.message }) }
  }
  const sos = async (r) => {
    try { await api(`/bookings/${r.booking_id}/sos`, { method: 'POST', body: { message: `SOS raised by guide for ${r.full_name}` } }); toast({ tone: 'critical', title: 'SOS sent to control room', body: r.full_name }); reload() }
    catch (e) { toast({ tone: 'error', title: 'SOS failed', body: e.message }) }
  }

  return (
    <Page className="max-w-7xl">
      <Link to="/guide" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> My batches</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold">{batch.trek_name}</h1><p className="text-slate-500">{fmtDate(batch.start_time)} → {fmtDate(batch.end_time)} · {roster.length} trekkers</p></div>
        <StatusBadge status={batch.status} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_420px]">
        <Reveal className="card overflow-hidden">
          <div className="h-[460px]">
            <BaseMap>
              <FitBounds points={[...route, ...roster.filter((r) => r.last_lat).map((r) => [r.last_lat, r.last_lng])]} fitKey={batch.batch_id} />
              <Polyline positions={route} pathOptions={{ color: '#059669', weight: 4, dashArray: '2 9', lineCap: 'round' }} />
              {checkpoints.map((c) => <Marker key={c.checkpoint_id} position={[c.lat, c.lng]} icon={checkpointIcon(c.seq_no, { summit: c.is_summit })}><Tooltip>{c.name}</Tooltip></Marker>)}
              {live && roster.filter((r) => r.last_lat).map((r) => (
                <Marker key={r.booking_id} position={[r.last_lat, r.last_lng]} icon={trekkerIcon(r.risk_band, { selected: selected === r.booking_id })}
                  eventHandlers={{ click: () => setSelected(r.booking_id) }}><Tooltip>{r.full_name} · {r.risk_score}</Tooltip></Marker>
              ))}
            </BaseMap>
          </div>
        </Reveal>
        <div className="space-y-3">
          {roster.map((r, i) => {
            const flags = [...(r.conditions ?? []), ...(r.has_heart_condition ? ['heart condition'] : [])]
            const nextCp = checkpoints.find((c) => !(r.checked_checkpoints ?? []).includes(c.checkpoint_id))
            return (
              <motion.div key={r.booking_id} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}
                onClick={() => setSelected(r.booking_id)}
                className={`card cursor-pointer p-4 transition ${selected === r.booking_id ? 'ring-2 ring-brand-400' : ''} ${r.risk_band === 'red' ? 'border-rose-200 bg-rose-50/50' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-bold">{r.full_name}</p><p className="text-xs text-slate-500">{r.age} y · {r.blood_group} · {r.experience_level}</p></div>
                  {live && <RiskBadge band={r.risk_band} score={r.risk_score} />}
                </div>
                {flags.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{flags.map((f) => <span key={f} className="chip bg-amber-50 text-amber-800"><HeartPulse size={11} /> {f}</span>)}</div>}
                {live && (r.risk_reasons ?? []).length > 0 && <p className="mt-2 text-xs font-medium text-rose-700">⚠️ {r.risk_reasons.join(' · ')}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{live ? `${r.current_checkpoint ?? 'Not started'} · SpO2 ${r.last_spo2 ?? '—'}% · ${timeAgo(r.last_ping_at)}` : <><Phone size={11} className="inline" /> {r.contact_name} ({r.contact_relation})</>}</span>
                  {live && (
                    <span className="flex gap-1.5">
                      {nextCp && <button onClick={(e) => { e.stopPropagation(); checkIn(r) }} className="btn-ghost px-2.5 py-1 text-xs"><Check size={12} /> {nextCp.name}</button>}
                      <button onClick={(e) => { e.stopPropagation(); sos(r) }} className="btn-danger px-2.5 py-1 text-xs">SOS</button>
                    </span>
                  )}
                </div>
              </motion.div>
            )
          })}
        </div>
      </div>
    </Page>
  )
}
