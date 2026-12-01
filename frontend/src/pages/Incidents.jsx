import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, Siren } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { INCIDENT_EMOJI, SeverityBadge, StatusBadge } from '../components/badges'
import IncidentDetail from '../components/IncidentDetail'
import { Empty, Loading, Page } from '../components/ui'
import { fmtDateTime, titleCase } from '../lib/format'
import { useApi, useLiveEvents } from '../lib/hooks'

export function IncidentBoard() {
  const [status, setStatus] = useState('open')
  const { data, loading, reload } = useApi(`/incidents?status=${status}&limit=200`, { intervalMs: 15000 })
  const navigate = useNavigate()
  useLiveEvents(() => reload())
  return (
    <Page className="max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="font-marker text-xl text-rose-600">incident board</p><h1 className="text-4xl font-extrabold">Incidents</h1></div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {['open', 'closed', 'all'].map((s) => (
            <button key={s} onClick={() => setStatus(s)} className="relative rounded-lg px-4 py-1.5 text-sm font-semibold capitalize">
              {status === s && <motion.span layoutId="inc-pill" className="absolute inset-0 rounded-lg bg-white shadow-sm" />}
              <span className="relative">{s}</span>
            </button>
          ))}
        </div>
      </div>
      {loading ? <Loading /> : !data?.length ? <div className="mt-8"><Empty icon={Siren} title="No incidents" body="Everyone is safe." /></div> : (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>{['Incident', 'Trekker', 'Trek', 'Severity', 'Status', 'Team', 'Opened'].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {data.map((i, idx) => (
                <motion.tr key={i.incident_id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(idx, 20) * 0.02 }}
                  onClick={() => navigate(`/incidents/${i.incident_id}`)} className="cursor-pointer border-b border-line last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold">{INCIDENT_EMOJI[i.type]} {titleCase(i.type)} <span className="text-slate-400">#{i.incident_id}</span></td>
                  <td className="px-4 py-3">{i.trekker_name}</td>
                  <td className="px-4 py-3 text-slate-600">{i.trek_name}</td>
                  <td className="px-4 py-3"><SeverityBadge severity={i.severity} /></td>
                  <td className="px-4 py-3"><StatusBadge status={i.status} /></td>
                  <td className="px-4 py-3 text-slate-600">{i.assigned_teams ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtDateTime(i.opened_at)}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  )
}

export function IncidentPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <Page>
      <button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> Back</button>
      <IncidentDetail id={id} />
    </Page>
  )
}

export function RescueHome() {
  const { data, loading, reload } = useApi('/rescue/missions', { intervalMs: 10000 })
  const [selected, setSelected] = useState(null)
  useLiveEvents(() => reload())
  if (loading) return <Page><Loading /></Page>
  const { team, missions } = data
  const active = missions.filter((m) => !['resolved', 'false_alarm'].includes(m.status))
  const current = selected ?? active[0]?.incident_id
  return (
    <Page className="max-w-7xl">
      <p className="font-marker text-xl text-blue-600">rescue team</p>
      <h1 className="text-4xl font-extrabold">{team.name}</h1>
      <p className="text-slate-500">{team.base_name} · {team.members_count} members · {team.specialization} · <span className={team.is_available ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>{team.is_available ? 'Available' : 'On a mission'}</span></p>
      <div className="mt-8 grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-2">
          {missions.length ? missions.map((m) => (
            <button key={m.incident_id} onClick={() => setSelected(m.incident_id)}
              className={`card w-full p-4 text-left transition hover:shadow-[var(--shadow-lift)] ${current === m.incident_id ? 'ring-2 ring-blue-400' : ''}`}>
              <div className="flex items-center justify-between"><p className="font-bold">{INCIDENT_EMOJI[m.type]} {titleCase(m.type)}</p><StatusBadge status={m.status} /></div>
              <p className="text-sm text-slate-600">{m.trekker_name} · {m.trek_name}</p>
              <p className="text-xs text-slate-400">Assigned {fmtDateTime(m.assigned_at)} · {m.distance_km} km</p>
            </button>
          )) : <Empty icon={Siren} title="No missions yet" body="Dispatches from the control room appear here instantly." />}
        </div>
        <div>{current ? <IncidentDetail id={current} /> : <Empty title="Select a mission" />}</div>
      </div>
    </Page>
  )
}

