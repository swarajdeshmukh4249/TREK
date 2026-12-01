import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Database, FlaskConical, Leaf, Play, ShieldAlert, Terminal, Timer, XCircle } from 'lucide-react'
import { Loading, Page } from '../components/ui'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'

const KEYWORDS = /\b(SELECT|FROM|WHERE|JOIN|LEFT|INNER|ON|AND|OR|NOT|IN|GROUP BY|ORDER BY|ROLLUP|PARTITION BY|OVER|WITH|RECURSIVE|UNION ALL|UNION|INTERSECT|AS|LIMIT|LATERAL|CASE|WHEN|THEN|ELSE|END|COUNT|SUM|AVG|MIN|MAX|RANK|LAG|FILTER|DESC|ASC|NULLS LAST|IS|NULL|EXISTS|DISTINCT|COALESCE|ROUND|EXTRACT|EPOCH|GREATEST|USING|true|false)\b/g
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function highlight(code, engine) {
  let html = escapeHtml(code)
  html = html.replace(/('[^']*')/g, '<span class="text-amber-300">$1</span>')
  if (engine === 'postgresql') html = html.replace(KEYWORDS, '<span class="text-sky-300 font-semibold">$1</span>')
  else html = html.replace(/("\$\w+")/g, '<span class="text-emerald-300 font-semibold">$1</span>')
  return html
}

const PLAYGROUND_EXAMPLES = [
  ['Top trekkers by trips', "SELECT u.full_name, COUNT(*) AS trips\nFROM bookings b JOIN users u ON u.user_id = b.trekker_id\nWHERE b.status = 'completed'\nGROUP BY u.full_name ORDER BY trips DESC LIMIT 10"],
  ['Busiest months', "SELECT to_char(start_time, 'YYYY-MM') AS month, SUM(seats_booked) AS seats\nFROM trek_batches GROUP BY 1 ORDER BY 1"],
  ['Try to write (blocked)', "UPDATE treks SET name = 'hacked' WHERE trek_id = 1"],
]

export default function Lab() {
  const { data: queries, loading } = useApi('/lab/queries')
  const [selectedId, setSelectedId] = useState(null)
  const [mode, setMode] = useState('catalogue')
  const selected = useMemo(() => (queries ?? []).find((q) => q.id === selectedId) ?? queries?.[0], [queries, selectedId])

  if (loading) return <Page><Loading label="Opening the lab" /></Page>
  const groups = [['postgresql', 'PostgreSQL', Database, 'text-sky-600'], ['mongodb', 'MongoDB', Leaf, 'text-emerald-600']]
  return (
    <Page className="max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-marker text-xl text-violet-600">db lab</p>
          <h1 className="text-4xl font-extrabold">Run the database, live</h1>
          <p className="mt-1 max-w-2xl text-slate-500">Every query runs against the real data as the read-only <code className="rounded bg-slate-100 px-1">trailguard_readonly</code> role: no writes, no medical data, 5-second timeout.</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {[['catalogue', 'Showcase queries', FlaskConical], ['playground', 'SQL playground', Terminal]].map(([k, label, Icon]) => (
            <button key={k} onClick={() => setMode(k)} className="relative flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold">
              {mode === k && <motion.span layoutId="lab-mode" className="absolute inset-0 rounded-lg bg-white shadow-sm" />}
              <Icon size={15} className="relative" /><span className="relative">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {mode === 'catalogue' ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="space-y-6 lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:self-start lg:overflow-y-auto">
            {groups.map(([engine, label, Icon, color]) => (
              <div key={engine}>
                <p className={`mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${color}`}><Icon size={14} /> {label}</p>
                <div className="space-y-1">
                  {queries.filter((q) => q.engine === engine).map((q) => (
                    <button key={q.id} onClick={() => setSelectedId(q.id)}
                      className={`relative w-full rounded-xl px-3 py-2.5 text-left text-sm transition ${selected?.id === q.id ? 'text-slate-900' : 'text-slate-600 hover:bg-white'}`}>
                      {selected?.id === q.id && <motion.span layoutId="lab-q" className="absolute inset-0 rounded-xl bg-white shadow-[var(--shadow-soft)] ring-1 ring-line" />}
                      <span className="relative block font-semibold leading-snug">{q.title}</span>
                      <span className="relative mt-0.5 block truncate text-[11px] text-slate-400">{q.concepts.join(' · ')}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </aside>
          <AnimatePresence mode="wait">
            {selected && <QueryRunner key={selected.id} q={selected} />}
          </AnimatePresence>
        </div>
      ) : <Playground />}
    </Page>
  )
}

function QueryRunner({ q }) {
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [explain, setExplain] = useState(true)
  const run = async () => {
    setBusy(true)
    try { setResult(await api(`/lab/queries/${q.id}/run?explain=${explain && q.engine === 'postgresql'}`, { method: 'POST' })) }
    catch (e) { setResult({ ok: false, error: e.message }) } finally { setBusy(false) }
  }
  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3 }} className="min-w-0 space-y-4">
      <div>
        <div className="flex flex-wrap gap-1.5">{q.concepts.map((c) => <span key={c} className="chip bg-violet-50 text-violet-700">{c}</span>)}</div>
        <h2 className="mt-2 text-2xl font-extrabold">{q.title}</h2>
        <p className="mt-1 text-slate-600">{q.description}</p>
      </div>
      <CodeBlock code={q.sql} engine={q.engine} />
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={run} disabled={busy} className="btn-primary px-5"><Play size={15} /> {busy ? 'Running…' : 'Run query'}</button>
        {q.engine === 'postgresql' && (
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-600">
            <input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} className="h-4 w-4 accent-brand-600" /> Show execution plan (EXPLAIN ANALYZE)
          </label>
        )}
      </div>
      <Result result={result} />
    </motion.section>
  )
}

function Playground() {
  const [sql, setSql] = useState(PLAYGROUND_EXAMPLES[0][1])
  const [explain, setExplain] = useState(false)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try { setResult(await api('/lab/sql', { method: 'POST', body: { sql, explain } })) }
    catch (e) { setResult({ ok: false, error: e.message }) } finally { setBusy(false) }
  }
  return (
    <div className="mt-8 space-y-4">
      <div className="flex flex-wrap gap-2">
        {PLAYGROUND_EXAMPLES.map(([label, code]) => <button key={label} onClick={() => setSql(code)} className="btn-ghost px-3 py-1.5 text-xs">{label}</button>)}
      </div>
      <textarea value={sql} onChange={(e) => setSql(e.target.value)} spellCheck={false}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run() }}
        className="min-h-56 w-full rounded-2xl border border-slate-800 bg-slate-950 p-5 font-mono text-sm leading-relaxed text-slate-100 outline-none focus:ring-4 focus:ring-brand-200" />
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={run} disabled={busy} className="btn-primary px-5"><Play size={15} /> {busy ? 'Running…' : 'Run'} <span className="text-xs opacity-70">⌘↵</span></button>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-600">
          <input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} className="h-4 w-4 accent-brand-600" /> EXPLAIN ANALYZE
        </label>
        <span className="text-xs text-slate-400">Read-only role · one statement · 5 s timeout · max 300 rows</span>
      </div>
      <Result result={result} />
    </div>
  )
}

function CodeBlock({ code, engine }) {
  return (
    <pre className="max-h-[420px] overflow-auto rounded-2xl bg-slate-950 p-5 text-[13px] leading-relaxed text-slate-200 shadow-inner">
      <code dangerouslySetInnerHTML={{ __html: highlight(code, engine) }} />
    </pre>
  )
}

function Result({ result }) {
  if (!result) return null
  if (!result.ok) {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
        <p className="flex items-center gap-2 font-bold text-rose-700"><ShieldAlert size={18} /> {result.sqlstate ? `SQLSTATE ${result.sqlstate}` : 'Error'}</p>
        <p className="mt-1 font-mono text-sm text-rose-800">{result.error}</p>
        {result.sqlstate === '42501' && <p className="mt-2 text-sm text-rose-700">This is the database's privilege system refusing access. The website can't override it.</p>}
        {result.sqlstate === '25006' && <p className="mt-2 text-sm text-rose-700">Read-only transaction: the lab can never change data.</p>}
      </motion.div>
    )
  }
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="chip bg-emerald-50 text-emerald-700"><CheckCircle2 size={13} /> {result.row_count} row{result.row_count === 1 ? '' : 's'}{result.truncated ? ' (first 300 shown)' : ''}</span>
        <span className="chip bg-slate-100 text-slate-600"><Timer size={13} /> {result.ms} ms</span>
        {result.plan?.execution_ms != null && <span className="chip bg-sky-50 text-sky-700">planner {result.plan.planning_ms?.toFixed(2)} ms · executor {result.plan.execution_ms?.toFixed(2)} ms</span>}
        {result.plan?.mongo_stages && <span className="chip bg-emerald-50 text-emerald-700">Plan: {result.plan.mongo_stages.join(' → ')}</span>}
      </div>
      {result.rows.length > 0 ? (
        <div className="card max-h-[460px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>{result.columns.map((c) => <th key={c} className="whitespace-nowrap px-4 py-2.5 font-semibold">{c}</th>)}</tr>
            </thead>
            <tbody>
              {result.rows.map((r, i) => (
                <motion.tr key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 25) * 0.015 }} className="border-t border-line">
                  {result.columns.map((c) => <td key={c} className="max-w-[420px] truncate whitespace-nowrap px-4 py-2 font-mono text-[12.5px]" title={fmt(r[c])}>{fmt(r[c])}</td>)}
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500"><XCircle size={16} className="mr-1 inline" />No rows returned.</p>}
      {result.plan?.nodes && <PlanTree nodes={result.plan.nodes} />}
    </motion.div>
  )
}

const fmt = (v) => v == null ? 'NULL' : typeof v === 'object' ? JSON.stringify(v) : String(v)

function PlanTree({ nodes }) {
  return (
    <div className="card p-4">
      <p className="font-bold">Execution plan <span className="text-xs font-normal text-slate-400">EXPLAIN (ANALYZE, BUFFERS)</span></p>
      <div className="mt-3 space-y-1.5">
        {nodes.map((n, i) => (
          <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
            style={{ marginLeft: n.depth * 22 }} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <span className="font-bold">{n.depth > 0 && '↳ '}{n.node}</span>
            {n.relation && <span className="chip bg-white text-slate-700 ring-1 ring-line">on {n.relation}</span>}
            {n.index && <span className="chip bg-emerald-100 text-emerald-800">index {n.index}</span>}
            {n.rows != null && <span className="text-xs text-slate-500">{n.rows} rows × {n.loops} · {n.ms?.toFixed(3)} ms</span>}
            {n.filter && <span className="w-full truncate font-mono text-[11px] text-slate-400">{n.filter}</span>}
          </motion.div>
        ))}
      </div>
    </div>
  )
}
