import { useState } from 'react'
import { Backpack } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Empty, Loading, Page } from '../components/ui'
import { useToast } from '../components/Toast'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { TripCard } from './Dashboard'

const GROUPS = [['Upcoming', (b) => b.status === 'confirmed' && b.batch_status === 'scheduled'],
  ['On the trail', (b) => b.status === 'confirmed' && b.batch_status === 'ongoing'],
  ['Completed', (b) => b.status === 'completed'], ['Cancelled', (b) => b.status === 'cancelled']]

export default function Trips() {
  const { data, loading, reload } = useApi('/me/bookings')
  const toast = useToast()
  const [busy, setBusy] = useState(null)
  const cancel = async (b) => {
    setBusy(b.booking_id)
    try { await api(`/bookings/${b.booking_id}/cancel`, { method: 'POST' }); toast({ tone: 'success', title: 'Booking cancelled', body: 'Your seat has been released.' }); reload() }
    catch (e) { toast({ tone: 'error', title: 'Could not cancel', body: e.message }) } finally { setBusy(null) }
  }
  return (
    <Page>
      <h1 className="text-4xl font-extrabold">My trips</h1>
      {loading ? <Loading /> : !data?.length ? (
        <div className="mt-8"><Empty icon={Backpack} title="No trips yet" body="Your bookings will appear here." action={<Link to="/treks" className="btn-primary">Find a trek</Link>} /></div>
      ) : GROUPS.map(([label, test]) => {
        const items = data.filter(test)
        if (!items.length) return null
        return (
          <section key={label} className="mt-10">
            <h2 className="mb-3 text-lg font-extrabold">{label} <span className="text-slate-400">· {items.length}</span></h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {items.map((b, i) => <TripCard key={b.booking_id} b={b} i={i} action={label === 'Upcoming' && (
                <button onClick={() => cancel(b)} disabled={busy === b.booking_id} className="btn-ghost px-3 py-1.5 text-xs">Cancel booking</button>)} />)}
            </div>
          </section>
        )
      })}
    </Page>
  )
}
