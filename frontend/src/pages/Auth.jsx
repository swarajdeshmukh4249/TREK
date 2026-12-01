import { useState } from 'react'
import { motion } from 'framer-motion'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import { ErrorNote, Spinner } from '../components/ui'
import { homeFor, useAuth } from '../lib/auth'
import { PHOTOS } from '../lib/photos'

const DEMO = [
  ['Trekker', 'trekker@trailguard.test'], ['Guide', 'guide@trailguard.test'],
  ['Rescuer', 'rescue@trailguard.test'], ['Admin', 'admin@trailguard.test'],
]

function Shell({ title, subtitle, children, photo }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden lg:block">
        <motion.img src={photo.src} alt={photo.caption} initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 text-white">
          <p className="font-marker text-2xl text-sunrise-300">every trek, watched over</p>
          <p className="mt-2 text-3xl font-extrabold">Trek further, knowing someone always knows where you are.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-6 py-28">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="w-full max-w-sm">
          <Logo />
          <h1 className="mt-8 text-3xl font-extrabold">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          {children}
        </motion.div>
      </div>
    </div>
  )
}

export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const from = useLocation().state?.from
  const [form, setForm] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { const me = await login(form.email, form.password); navigate(from ?? homeFor(me?.role)) }
    catch (err) { setError(err) } finally { setBusy(false) }
  }
  return (
    <Shell title="Welcome back" subtitle="Log in to your TrailGuard account." photo={PHOTOS.kalsubai}>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <div><label className="label" htmlFor="email">E-mail</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div><label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
        <ErrorNote error={error} />
        <button className="btn-primary w-full py-3" disabled={busy}>{busy ? <Spinner className="h-4 w-4 border-white/40 border-t-white" /> : 'Log in'}</button>
      </form>
      <div className="mt-8 rounded-2xl border border-line bg-white p-4">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Demo accounts · password Trail@123</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {DEMO.map(([role, email]) => (
            <button key={role} type="button" onClick={() => setForm({ email, password: 'Trail@123' })}
              className="rounded-xl border border-line px-3 py-2 text-left text-sm font-semibold transition hover:border-brand-300 hover:bg-brand-50">
              {role}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-6 text-center text-sm text-slate-500">New here? <Link to="/register" className="font-semibold text-brand-700">Create an account</Link></p>
    </Shell>
  )
}

export function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { await register(form); navigate('/profile', { state: { welcome: true } }) }
    catch (err) { setError(err) } finally { setBusy(false) }
  }
  return (
    <Shell title="Create your account" subtitle="Takes a minute. Your safety profile comes next." photo={PHOTOS.triund}>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <div><label className="label" htmlFor="name">Full name</label><input id="name" className="input" required minLength={2} value={form.full_name} onChange={set('full_name')} /></div>
        <div><label className="label" htmlFor="remail">E-mail</label><input id="remail" className="input" type="email" required value={form.email} onChange={set('email')} /></div>
        <div><label className="label" htmlFor="phone">Phone</label><input id="phone" className="input" required pattern="\+?[0-9]{10,14}" placeholder="9876543210" value={form.phone} onChange={set('phone')} /></div>
        <div><label className="label" htmlFor="rpass">Password</label><input id="rpass" className="input" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} /></div>
        <ErrorNote error={error} />
        <button className="btn-accent w-full py-3" disabled={busy}>{busy ? <Spinner className="h-4 w-4 border-white/40 border-t-white" /> : 'Create account'}</button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">Already have an account? <Link to="/login" className="font-semibold text-brand-700">Log in</Link></p>
    </Shell>
  )
}
