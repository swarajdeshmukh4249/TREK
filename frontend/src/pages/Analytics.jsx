import { motion } from 'framer-motion'
import { Activity, Clock, Siren, Users } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import Counter from '../components/Counter'
import { Loading, Page, Reveal } from '../components/ui'
import { titleCase } from '../lib/format'
import { useApi } from '../lib/hooks'

const PALETTE = ['#059669', '#f97316', '#0ea5e9', '#e11d48', '#8b5cf6', '#eab308']
const tip = { contentStyle: { borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 } }
const axis = { tick: { fontSize: 11, fill: '#64748b' }, axisLine: false, tickLine: false }

export default function Analytics() {
  const { data, loading } = useApi('/analytics/overview')
  const stats = useApi('/stats').data
  if (loading || !data) return <Page><Loading label="Crunching numbers" /></Page>
  const total = data.incidents_by_type.reduce((s, x) => s + x.count, 0)
  const kpis = [
    [Users, stats?.completed_trips, 'Trips completed', 'from-brand-500 to-brand-700'],
    [Siren, total, 'Incidents handled', 'from-rose-500 to-rose-700'],
    [Clock, stats?.avg_dispatch_minutes, 'Avg dispatch (min)', 'from-sky-500 to-sky-700', 1],
    [Activity, data.pings_last_24h, 'GPS pings, last 24 h', 'from-violet-500 to-violet-700'],
  ]
  return (
    <Page className="max-w-7xl">
      <p className="font-marker text-xl text-brand-600">analytics</p>
      <h1 className="text-4xl font-extrabold">Safety at a glance</h1>
      <p className="mt-1 text-slate-500">PostgreSQL aggregates (window functions, LATERAL joins, materialized views) and MongoDB pipelines ($bucket, $group, $unwind).</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map(([Icon, v, label, grad, dec], i) => (
          <motion.div key={label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} whileHover={{ y: -4 }}
            className={`overflow-hidden rounded-3xl bg-gradient-to-br ${grad} p-5 text-white shadow-[var(--shadow-lift)]`}>
            <Icon size={20} className="opacity-80" />
            <p className="mt-4 text-4xl font-extrabold"><Counter value={v} decimals={dec ?? 0} /></p>
            <p className="text-sm opacity-85">{label}</p>
          </motion.div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Chart title="Incidents per month" sub="Critical vs. all" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={data.incidents_by_month}>
              <defs>{['#0ea5e9', '#e11d48'].map((c) => <linearGradient key={c} id={`g${c.slice(1)}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity={0.35} /><stop offset="100%" stopColor={c} stopOpacity={0} /></linearGradient>)}</defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} /><XAxis dataKey="month" {...axis} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Legend />
              <Area type="monotone" dataKey="incidents" stroke="#0ea5e9" fill="url(#g0ea5e9)" strokeWidth={2.5} name="All incidents" />
              <Area type="monotone" dataKey="critical" stroke="#e11d48" fill="url(#ge11d48)" strokeWidth={2.5} name="Critical" />
            </AreaChart>
          </ResponsiveContainer>
        </Chart>
        <Chart title="By type">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={data.incidents_by_type.map((d) => ({ ...d, name: titleCase(d.type) }))} dataKey="count" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={3}>
                {data.incidents_by_type.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
              </Pie><Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </Chart>
        <Chart title="SpO2 vs altitude" sub="MongoDB $bucket over the vitals time-series" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data.spo2_by_altitude}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} /><XAxis dataKey="band" {...axis} /><YAxis {...axis} domain={[75, 100]} unit="%" /><Tooltip {...tip} /><Legend />
              <Line type="monotone" dataKey="avg_spo2" name="Average SpO2" stroke="#0ea5e9" strokeWidth={3} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="min_spo2" name="Lowest SpO2" stroke="#e11d48" strokeWidth={2} strokeDasharray="5 5" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Chart>
        <Chart title="When incidents happen" sub="Hour of day (IST)">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.incidents_by_hour}><XAxis dataKey="hour" {...axis} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="count" fill="#f97316" radius={[6, 6, 0, 0]} name="Incidents" /></BarChart>
          </ResponsiveContainer>
        </Chart>
        <Chart title="Safety by trek" sub="Incidents per 100 trekkers (materialized view)" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.trek_safety} layout="vertical" margin={{ left: 40 }}>
              <XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" {...axis} width={170} /><Tooltip {...tip} />
              <Bar dataKey="incidents_per_100" name="Incidents / 100" radius={[0, 6, 6, 0]}>
                {data.trek_safety.map((t) => <Cell key={t.trek_id} fill={{ A: '#059669', B: '#0ea5e9', C: '#f59e0b', D: '#e11d48' }[t.safety_grade] ?? '#94a3b8'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Chart>
        <Chart title="Trekkers per month">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.trekkers_by_month}><XAxis dataKey="month" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="trekkers" fill="#059669" radius={[6, 6, 0, 0]} name="Trekkers" /></BarChart>
          </ResponsiveContainer>
        </Chart>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Reveal className="card p-5">
          <p className="font-bold">Slowest checkpoints</p>
          <p className="text-xs text-slate-500">Average delay vs. plan (window-function view + join over partitioned check-ins)</p>
          <div className="mt-4 space-y-2.5">
            {data.slow_checkpoints.map((c, i) => {
              const max = Math.max(...data.slow_checkpoints.map((x) => x.avg_delay_min))
              return (
                <div key={`${c.trek}-${c.checkpoint}`}>
                  <div className="flex justify-between text-sm"><span><b>{c.checkpoint}</b> <span className="text-slate-500">· {c.trek}</span></span><span className="font-semibold">{c.avg_delay_min} min</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <motion.div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500" initial={{ width: 0 }} whileInView={{ width: `${(c.avg_delay_min / max) * 100}%` }} viewport={{ once: true }} transition={{ delay: i * 0.06, duration: 0.8 }} />
                  </div>
                </div>
              )
            })}
          </div>
        </Reveal>
        <Reveal className="card p-5">
          <p className="font-bold">Rescue team workload</p>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-slate-400"><tr><th className="py-2">Team</th><th>Missions</th><th>Avg km</th><th>Avg ETA</th></tr></thead>
            <tbody>{data.team_workload.map((t) => <tr key={t.name} className="border-t border-line"><td className="py-2 font-semibold">{t.name}</td><td>{t.missions}</td><td>{t.avg_distance_km ?? '—'}</td><td>{t.avg_eta_min ? `${t.avg_eta_min} min` : '—'}</td></tr>)}</tbody>
          </table>
          <p className="mt-5 font-bold">Trail report tags <span className="text-xs font-normal text-slate-400">(MongoDB $unwind + $group)</span></p>
          <div className="mt-2 flex flex-wrap gap-2">{data.top_report_tags.map((t) => <span key={t.tag} className="chip bg-slate-100 text-slate-700">#{t.tag} · {t.count}</span>)}</div>
        </Reveal>
      </div>
    </Page>
  )
}

function Chart({ title, sub, children, className = '' }) {
  return (
    <Reveal className={`card p-5 ${className}`}>
      <p className="font-bold">{title}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}
      <div className="mt-3">{children}</div>
    </Reveal>
  )
}
