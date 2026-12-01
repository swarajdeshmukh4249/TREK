import { Page, Reveal } from '../components/ui'
import { PHOTOS, commonsPage } from '../lib/photos'

export default function Credits() {
  return (
    <Page>
      <h1 className="text-4xl font-extrabold">Photo credits</h1>
      <p className="mt-2 text-slate-500">All photos come from Wikimedia Commons under free licences. Map tiles and satellite imagery © Esri and its data partners; map data © OpenStreetMap contributors.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Object.values(PHOTOS).map((p, i) => (
          <Reveal key={p.file} delay={i * 0.03} className="card overflow-hidden">
            <img src={p.src} alt={p.caption} loading="lazy" className="aspect-video w-full object-cover" />
            <div className="p-4 text-sm">
              <p className="font-semibold">{p.caption}</p>
              <p className="mt-1 text-slate-500">by {p.author} · {p.license}</p>
              <a href={commonsPage(p.file)} target="_blank" rel="noreferrer" className="mt-1 inline-block text-brand-700 hover:underline">Source</a>
            </div>
          </Reveal>
        ))}
      </div>
    </Page>
  )
}
