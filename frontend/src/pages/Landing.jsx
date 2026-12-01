import Hero from '../components/landing/Hero'
import PhoneStory from '../components/landing/PhoneStory'
import TrekShowcase from '../components/landing/TrekShowcase'
import Cinematic from '../components/landing/Cinematic'
import Roles from '../components/landing/Roles'
import FinalCta from '../components/landing/FinalCta'
import { useApi } from '../lib/hooks'

export default function Landing() {
  const { data: stats } = useApi('/stats', { intervalMs: 15000 })
  const { data: treks } = useApi('/treks')
  return (
    <>
      <Hero stats={stats} />
      <PhoneStory />
      {treks?.length > 0 && <TrekShowcase treks={[...treks].sort((a, b) => a.trek_id - b.trek_id)} />}
      <Cinematic stats={stats} />
      <Roles />
      <FinalCta />
    </>
  )
}
