import { NavLink, Route, Routes } from 'react-router-dom'
import { HeartHandshake, Mail, MessageCircle, ChartNoAxesColumn } from 'lucide-react'

const links = [
  { to: '/foodshare', label: 'FoodShare', icon: HeartHandshake },
  { to: '/postoffice', label: 'PostOffice', icon: Mail },
  { to: '/board', label: 'Message Board', icon: MessageCircle },
  { to: '/impact', label: 'Impact', icon: ChartNoAxesColumn },
]

function Welcome() {
  return <section className="welcome"><p className="eyebrow">A little good goes a long way</p><h1>Good things<br /><em>find their way.</em></h1><p className="intro">A community for sharing what we have and making room for connection.</p><NavLink className="button" to="/foodshare">Explore FoodShare <span aria-hidden="true">↗</span></NavLink><div className="season"><span>SEASONAL STORY</span><strong>Winter Wedding Food Rescue</strong><p>Celebrate generously. Share thoughtfully.</p></div></section>
}

function Placeholder({ title, description }: { title: string; description: string }) {
  return <section className="placeholder"><p className="eyebrow">Alora community</p><h1>{title}</h1><p className="intro">{description}</p><p className="note">This space is being prepared. More to come soon.</p></section>
}

export default function App() {
  return <div className="shell"><header><NavLink className="brand" to="/">alora<span>✳</span></NavLink><nav aria-label="Main navigation">{links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><Icon size={17} strokeWidth={1.7} /><span>{label}</span></NavLink>)}</nav><div className="header-note">A community, in bloom <span>✳</span></div></header><main><Routes><Route path="/" element={<Welcome />} /><Route path="/foodshare" element={<Placeholder title="FoodShare" description="Good food deserves a good next chapter. Find a local food rescue or learn how to share surplus." />} /><Route path="/postoffice" element={<Placeholder title="PostOffice" description="A shared space for letters and kind words, created with our community team." />} /><Route path="/board" element={<Placeholder title="Message Board" description="Community notes and announcements will find a home here." />} /><Route path="/impact" element={<Placeholder title="Impact, together" description="Verified community impact will appear here as the platform grows." />} /></Routes></main><footer className="items-center"><span>Made for sharing, wherever you are.</span><a className="inline-flex min-h-11 items-center self-center text-sm text-[#314d39] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2" href={`${import.meta.env.BASE_URL}noel-post/`}>The Noel Post</a><span>Alora © 2026</span></footer></div>
}
