export default function Logo({ className = '', light = false }) {
  return (
    <span className={`flex items-center gap-2 font-display text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-slate-900'} ${className}`}>
      <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 shadow-[0_6px_14px_-4px_var(--color-brand-600)]">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M2 20 9.5 6l4.2 7.4L16 10l6 10z" fill="white"/><circle cx="17.5" cy="5" r="2" fill="#fdba74"/></svg>
      </span>
      TrailGuard
    </span>
  )
}
