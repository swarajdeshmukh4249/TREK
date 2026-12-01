import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { LogOut, Menu, X } from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import Logo from './Logo'
import { homeFor, useAuth } from '../lib/auth'

const LINKS = {
  public: [['/treks', 'Treks'], ['/#story', 'How it works']],
  trekker: [['/dashboard', 'My trek'], ['/trips', 'My trips'], ['/profile', 'Safety profile'], ['/treks', 'Treks']],
  guide: [['/guide', 'My batches'], ['/treks', 'Treks']],
  rescuer: [['/rescue', 'Missions'], ['/control', 'Live map']],
  admin: [['/control', 'Control room'], ['/incidents', 'Incidents'], ['/analytics', 'Analytics'], ['/lab', 'DB Lab'], ['/treks', 'Treks']],
}

export default function Navbar() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const overHero = pathname === '/' && !scrolled

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => setOpen(false), [pathname])

  const links = LINKS[user?.role] ?? LINKS.public
  return (
    <motion.header initial={{ y: -80 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      className="fixed inset-x-0 top-3 z-[1000] px-3">
      <nav className={clsx('mx-auto flex max-w-5xl items-center justify-between rounded-2xl px-3 py-2 transition-all duration-500 sm:px-4',
        overHero ? 'bg-white/15 shadow-none backdrop-blur-md' : 'bg-white/85 shadow-[var(--shadow-soft)] ring-1 ring-black/5 backdrop-blur-xl')}>
        <Link to={user ? homeFor(user.role) : '/'}><Logo light={overHero} /></Link>
        <div className="hidden items-center gap-1 md:flex">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end className={({ isActive }) => clsx('relative rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              overHero ? 'text-white/90 hover:text-white' : isActive && !to.includes('#') ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900')}>
              {({ isActive }) => (<>
                {isActive && !to.includes('#') && !overHero && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg bg-slate-100" transition={{ type: 'spring', stiffness: 350, damping: 30 }} />}
                <span className="relative">{label}</span>
              </>)}
            </NavLink>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span className={clsx('hidden text-right text-xs leading-tight sm:block', overHero ? 'text-white' : 'text-slate-600')}>
                <b className="block">{user.name}</b><span className="capitalize opacity-70">{user.role}</span>
              </span>
              <button onClick={() => { logout(); navigate('/') }} className={clsx('grid h-9 w-9 place-items-center rounded-xl transition', overHero ? 'text-white hover:bg-white/15' : 'text-slate-500 hover:bg-slate-100')} title="Log out" aria-label="Log out">
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className={clsx('hidden rounded-xl px-3 py-2 text-sm font-semibold sm:block', overHero ? 'text-white' : 'text-slate-700 hover:bg-slate-100')}>Log in</Link>
              <Link to="/register" className="rounded-xl bg-sunrise-500 px-4 py-2 text-sm font-bold text-white shadow-[0_8px_18px_-8px_var(--color-sunrise-500)] transition hover:-translate-y-0.5 hover:bg-sunrise-600">Get started</Link>
            </>
          )}
          <button onClick={() => setOpen((o) => !o)} className={clsx('grid h-9 w-9 place-items-center rounded-xl md:hidden', overHero ? 'text-white' : 'text-slate-700')} aria-label="Menu">
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            className="mx-auto mt-2 max-w-5xl rounded-2xl bg-white p-2 shadow-[var(--shadow-lift)] md:hidden">
            {links.map(([to, label]) => <Link key={to} to={to} className="block rounded-xl px-4 py-3 text-sm font-semibold hover:bg-slate-50">{label}</Link>)}
            {!user && <Link to="/login" className="block rounded-xl px-4 py-3 text-sm font-semibold hover:bg-slate-50">Log in</Link>}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  )
}
