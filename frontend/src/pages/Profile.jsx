import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { HeartPulse, Phone, Plus, Star, Trash2, UserRound } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useToast } from '../components/Toast'
import { Loading, Page, Reveal } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useApi } from '../lib/hooks'

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const EMPTY = { date_of_birth: '', gender: '', blood_group: 'O+', experience_level: 'beginner', city: '',
  medical: { conditions: '', allergies: '', medications: '', has_asthma: false, has_heart_condition: false, resting_spo2: '', notes: '' } }

export default function Profile() {
  const { data, loading, reload } = useApi('/me/profile')
  const { refresh } = useAuth()
  const toast = useToast()
  const welcome = useLocation().state?.welcome
  const [form, setForm] = useState(EMPTY)
  const [contact, setContact] = useState({ name: '', relation: 'mother', phone: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!data?.profile) return
    const p = data.profile, m = data.medical ?? {}
    setForm({ date_of_birth: p.date_of_birth, gender: p.gender ?? '', blood_group: p.blood_group, experience_level: p.experience_level, city: p.city ?? '',
      medical: { conditions: (m.conditions ?? []).join(', '), allergies: (m.allergies ?? []).join(', '), medications: m.medications ?? '',
        has_asthma: !!m.has_asthma, has_heart_condition: !!m.has_heart_condition, resting_spo2: m.resting_spo2 ?? '', notes: m.notes ?? '' } })
  }, [data])

  const setM = (k, v) => setForm({ ...form, medical: { ...form.medical, [k]: v } })
  const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean)

  const save = async (e) => {
    e.preventDefault(); setSaving(true)
    try {
      await api('/me/profile', { method: 'PUT', body: { ...form, gender: form.gender || null, city: form.city || null,
        medical: { ...form.medical, conditions: list(form.medical.conditions), allergies: list(form.medical.allergies),
          resting_spo2: form.medical.resting_spo2 ? Number(form.medical.resting_spo2) : null,
          medications: form.medical.medications || null, notes: form.medical.notes || null } } })
      toast({ tone: 'success', title: 'Safety profile saved' }); reload(); refresh()
    } catch (err) { toast({ tone: 'error', title: 'Could not save', body: err.message }) } finally { setSaving(false) }
  }
  const addContact = async (e) => {
    e.preventDefault()
    try { await api('/me/contacts', { method: 'POST', body: contact }); setContact({ name: '', relation: 'mother', phone: '' }); reload(); refresh(); toast({ tone: 'success', title: 'Contact added' }) }
    catch (err) { toast({ tone: 'error', title: 'Could not add contact', body: err.message }) }
  }
  const contactAction = async (path, method = 'POST') => {
    try { await api(path, { method }); reload(); refresh() } catch (err) { toast({ tone: 'error', title: 'Failed', body: err.message }) }
  }

  if (loading) return <Page><Loading /></Page>
  return (
    <Page>
      <p className="font-marker text-xl text-brand-600">{welcome ? 'welcome aboard!' : 'stay safe out there'}</p>
      <h1 className="text-4xl font-extrabold">Safety profile</h1>
      <p className="mt-1 max-w-2xl text-slate-500">Rescuers see this when you can't speak for yourself. Only you, your guide, rescuers and the control room can read it (enforced by PostgreSQL row-level security).</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_380px]">
        <Reveal>
          <form onSubmit={save} className="card space-y-6 p-6">
            <Section icon={UserRound} title="About you">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Date of birth"><input type="date" className="input" required value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} /></Field>
                <Field label="Blood group"><select className="input" value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}>{BLOOD.map((b) => <option key={b}>{b}</option>)}</select></Field>
                <Field label="Gender"><select className="input" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></Field>
                <Field label="Experience"><select className="input" value={form.experience_level} onChange={(e) => setForm({ ...form, experience_level: e.target.value })}>
                  <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></Field>
                <Field label="City" className="sm:col-span-2"><input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
              </div>
            </Section>
            <Section icon={HeartPulse} title="Medical">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Conditions (comma separated)" className="sm:col-span-2"><input className="input" placeholder="asthma, hypertension" value={form.medical.conditions} onChange={(e) => setM('conditions', e.target.value)} /></Field>
                <Field label="Allergies"><input className="input" placeholder="penicillin" value={form.medical.allergies} onChange={(e) => setM('allergies', e.target.value)} /></Field>
                <Field label="Resting SpO2 %"><input type="number" min="70" max="100" className="input" value={form.medical.resting_spo2} onChange={(e) => setM('resting_spo2', e.target.value)} /></Field>
                <Field label="Medications" className="sm:col-span-2"><input className="input" value={form.medical.medications} onChange={(e) => setM('medications', e.target.value)} /></Field>
                <Toggle label="I have asthma" checked={form.medical.has_asthma} onChange={(v) => setM('has_asthma', v)} />
                <Toggle label="I have a heart condition" checked={form.medical.has_heart_condition} onChange={(v) => setM('has_heart_condition', v)} />
                <Field label="Notes for rescuers" className="sm:col-span-2"><textarea className="input min-h-20" value={form.medical.notes} onChange={(e) => setM('notes', e.target.value)} /></Field>
              </div>
            </Section>
            <div className="flex justify-end"><button className="btn-primary px-6" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></div>
          </form>
        </Reveal>

        <Reveal delay={0.1} className="space-y-4">
          <div className="card p-5">
            <p className="flex items-center gap-2 font-bold"><Phone size={18} className="text-sunrise-500" /> Emergency contacts</p>
            <div className="mt-4 space-y-2">
              {(data?.contacts ?? []).map((c) => (
                <motion.div layout key={c.contact_id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{c.name} {c.is_primary && <span className="chip ml-1 bg-brand-50 text-brand-700">Primary</span>}</p>
                    <p className="text-xs capitalize text-slate-500">{c.relation} · {c.phone}</p></div>
                  {!c.is_primary && <button title="Make primary" onClick={() => contactAction(`/me/contacts/${c.contact_id}/primary`)} className="text-slate-400 hover:text-amber-500"><Star size={16} /></button>}
                  <button title="Remove" onClick={() => contactAction(`/me/contacts/${c.contact_id}`, 'DELETE')} className="text-slate-400 hover:text-rose-600"><Trash2 size={16} /></button>
                </motion.div>
              ))}
              {!data?.contacts?.length && <p className="text-sm text-slate-500">No contacts yet. The first one becomes primary automatically (a database trigger).</p>}
            </div>
            {data?.profile ? (
              <form onSubmit={addContact} className="mt-4 space-y-2 border-t border-line pt-4">
                <input className="input" placeholder="Name" required minLength={2} value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
                <div className="flex gap-2">
                  <select className="input w-32" value={contact.relation} onChange={(e) => setContact({ ...contact, relation: e.target.value })}>
                    {['mother', 'father', 'spouse', 'sibling', 'friend'].map((r) => <option key={r} value={r}>{r}</option>)}</select>
                  <input className="input" placeholder="Phone" required pattern="\+?[0-9]{10,14}" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
                </div>
                <button className="btn-ghost w-full"><Plus size={15} /> Add contact</button>
              </form>
            ) : <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Save your profile first, then add contacts.</p>}
          </div>
        </Reveal>
      </div>
    </Page>
  )
}

const Section = ({ icon: Icon, title, children }) => (
  <div><p className="mb-4 flex items-center gap-2 font-bold"><Icon size={18} className="text-brand-600" /> {title}</p>{children}</div>
)
const Field = ({ label, children, className }) => <div className={className}><label className="label">{label}</label>{children}</div>
const Toggle = ({ label, checked, onChange }) => (
  <button type="button" onClick={() => onChange(!checked)} className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition ${checked ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-line bg-white'}`}>
    {label}
    <span className={`relative h-6 w-10 rounded-full transition ${checked ? 'bg-brand-500' : 'bg-slate-300'}`}>
      <motion.span layout className="absolute top-1 h-4 w-4 rounded-full bg-white shadow" style={{ left: checked ? 20 : 4 }} />
    </span>
  </button>
)
