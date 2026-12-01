import { Link } from 'react-router-dom'
import Logo from './Logo'

export default function Footer() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-slate-500">An intelligent trekker safety platform built on PostgreSQL and MongoDB. A DBMS course project.</p>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Explore</p>
          <ul className="mt-3 space-y-2 text-sm font-medium text-slate-600">
            <li><Link to="/treks" className="hover:text-slate-900">All treks</Link></li>
            <li><Link to="/#story" className="hover:text-slate-900">How it works</Link></li>
            <li><Link to="/register" className="hover:text-slate-900">Create account</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Project</p>
          <ul className="mt-3 space-y-2 text-sm font-medium text-slate-600">
            <li><Link to="/credits" className="hover:text-slate-900">Photo credits</Link></li>
            <li><a href="/api/docs" className="hover:text-slate-900">API docs</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-5 text-center text-xs text-slate-400">
        Demo data only. Coordinates are approximate and not for navigation.
      </div>
    </footer>
  )
}
