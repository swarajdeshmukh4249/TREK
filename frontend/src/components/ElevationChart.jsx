import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { durationLabel } from '../lib/format'

/** Altitude profile along the checkpoints (x = planned time from start). */
export default function ElevationChart({ checkpoints, height = 220 }) {
  const data = checkpoints.map((c) => ({ name: c.name, t: c.cumulative_minutes, alt: c.altitude_m }))
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="elev" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity={0.45} />
            <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="t" tickFormatter={durationLabel} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} unit=" m" width={64} domain={['dataMin - 100', 'dataMax + 100']} />
        <Tooltip formatter={(v) => [`${v.toLocaleString('en-IN')} m`, 'Altitude']} labelFormatter={(_, p) => p?.[0]?.payload?.name ?? ''}
          contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }} />
        <Area type="monotone" dataKey="alt" stroke="#059669" strokeWidth={2.5} fill="url(#elev)" dot={{ r: 4, fill: '#059669', strokeWidth: 2, stroke: 'white' }} animationDuration={1400} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
