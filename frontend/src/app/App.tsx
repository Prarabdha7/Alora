import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import SantaReindeer from '../assets/christmas-sleigh.webp'
import {
  createPostOfficeNote, fetchPostOfficeNotes,
  likePostOfficeNote, postOfficeApiEnabled, replyToPostOfficeNote,
} from './postofficeApi'
import type { PostOfficeNote } from './postofficeApi'
import {
  claimDonation, completeDonation, confirmRegistration, createDonation, donationsApiEnabled, expressDonationInterest, fetchDonationInterests, fetchDonations, fetchMyClaims, fetchMyDonations, register,
} from './foodshareApi'
import type { Donation, DonationDraft, DonationInterest } from './foodshareApi'
import { AuthProvider, useAuth } from './auth'
import { fetchImpactSummary, impactApiEnabled } from './impactApi'
import WinterWeddingRescue from './WinterWeddingRescue'
import { subscribeToUpdates, subscriptionsApiEnabled, unsubscribeFromUpdates, weeklyEmailsEnabled } from './subscriptionApi'
import {
  ArrowDown, ArrowRight, ArrowUpRight, Check,
  HandHeart, Heart, HeartHandshake, Mail,
  MapPin, Menu, MessageCircle, PackageCheck, Search, Send, Snowflake,
  Sparkles, TreePine, X, ChartNoAxesColumn, Clock3, Trash2,
} from 'lucide-react'

type Category = 'help' | 'kind' | 'letter' | 'wish' | 'thanks' | 'offer'
type Note = PostOfficeNote & { board?: 'postoffice' | 'community'; ownerId?: string; localOnly?: boolean }
type PostOfficeDraft = { category: Category | 'offer'; message: string; author: string; board: 'postoffice' | 'community' }
type LetterFlight = { draft: PostOfficeDraft; startX: number; startY: number }
type Listing = { id: string; title: string; type: string; amount: string; place: string; date: string; color: string; status?: string; claimantEmail?: string; donorEmail?: string; rescuePriority?: string; giverPickupConfirmedAt?: string; claimerPickupConfirmedAt?: string }
const POSTOFFICE_STORAGE_KEY = 'alora-winter-notes'
const POSTOFFICE_OWNER_KEY = 'alora-postoffice-owner'

function getPostOfficeOwnerId() {
  try {
    const saved = window.localStorage.getItem(POSTOFFICE_OWNER_KEY)
    if (saved) return saved
    const id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
    window.localStorage.setItem(POSTOFFICE_OWNER_KEY, id)
    return id
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

function readSavedNotes(board: 'postoffice' | 'community', ownerId: string): Note[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(POSTOFFICE_STORAGE_KEY) || '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter((note): note is Note => Boolean(note && typeof note === 'object' && categories[note.category as Category] && (note.board || 'postoffice') === board)).map(note => ({ ...note, ownerId: note.ownerId || ownerId, localOnly: true }))
  } catch {
    return []
  }
}

function saveNotes(board: 'postoffice' | 'community', notes: Note[]) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(POSTOFFICE_STORAGE_KEY) || '[]')
    const otherBoard = Array.isArray(saved) ? saved.filter(note => note && typeof note === 'object' && (note.board || 'postoffice') !== board) : []
    window.localStorage.setItem(POSTOFFICE_STORAGE_KEY, JSON.stringify([...otherBoard, ...notes.map(note => ({ ...note, board }))]))
  } catch { /* Storage may be unavailable. */ }
}

const categories: Record<Category, { label: string; color: string; icon: string }> = {
  help: { label: 'Help wanted', color: 'blue', icon: '♡' },
  kind: { label: 'Kind words', color: 'yellow', icon: '✳' },
  letter: { label: 'Open letters', color: 'purple', icon: 'Dear…' },
  wish: { label: 'Winter wishes', color: 'green', icon: '☆' },
  thanks: { label: 'Gratitude', color: 'pink', icon: 'thank you' },
  offer: { label: 'Things to share', color: 'green', icon: 'offer' },
}
const categoryOrder: Category[] = ['help', 'kind', 'letter', 'wish', 'thanks', 'offer']
function CategoryIcon({ category }: { category: Category }) {
  if (category === 'help') return <HandHeart size={17} aria-hidden="true" />
  if (category === 'kind') return <HeartHandshake size={17} aria-hidden="true" />
  if (category === 'letter') return <Mail size={17} aria-hidden="true" />
  if (category === 'wish') return <Sparkles size={17} aria-hidden="true" />
  if (category === 'thanks') return <Heart size={17} aria-hidden="true" />
  return <PackageCheck size={17} aria-hidden="true" />
}
function listingFromDonation(donation: Donation): Listing {
  const colors = ['mint', 'peach', 'lavender']
  const color = colors[donation.donationId.charCodeAt(0) % colors.length]
  return {
    id: donation.donationId,
    title: donation.title,
    type: donation.category,
    amount: `${donation.quantity} ${donation.unit}`,
    place: `${donation.location.locality}, ${donation.location.region}`,
    date: new Date(donation.collectionDeadline).toLocaleString(),
    color,
    status: donation.status,
    claimantEmail: donation.claimantEmail,
    donorEmail: donation.donorEmail,
    rescuePriority: donation.rescuePriority,
    giverPickupConfirmedAt: donation.giverPickupConfirmedAt,
    claimerPickupConfirmedAt: donation.claimerPickupConfirmedAt,
  }
}

function toLocalDateTime(value: Date) {
  const localTime = new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
  return localTime.toISOString().slice(0, 16)
}

function PostOfficeHolidayTrim() {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return <div aria-hidden="true" className="wrap pointer-events-none pt-4 sm:pt-6">
    <div className="overflow-hidden rounded-2xl border border-[#8f723d] bg-[#13241b] shadow-[0_14px_32px_#193a3029]">
      <img src={`${import.meta.env.BASE_URL}post-office-bells.webp`} onError={() => setFailed(true)} alt="" width={948} height={316} className="block h-auto max-h-[340px] w-full object-cover object-center" />
    </div>
  </div>
}

function Header() {
  const { signedIn, ready, signOut } = useAuth()
  const { pathname } = useLocation()
  const isPostOffice = /^\/postoffice\/*$/i.test(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  const [showAccount, setShowAccount] = useState(false)
  const [accountError, setAccountError] = useState('')
  const nav = [
    { to: '/foodshare', label: 'FoodShare', icon: HeartHandshake },
    { to: '/winter-wedding-rescue', label: 'Wedding rescue', icon: Snowflake },
    { to: '/postoffice', label: 'Post Office', icon: Mail },
    { to: '/board', label: 'Community board', icon: MessageCircle },
    { to: '/impact', label: 'Our impact', icon: ChartNoAxesColumn },
  ]
  return <><div className="topline"><Snowflake size={14} aria-hidden="true" /> Christmas in the neighbourhood <span aria-hidden="true">✦</span></div><header className="site-header">
    <Link className="brand" to="/" onClick={() => setMenuOpen(false)}><span className="brand-mark"><TreePine size={21} /></span><span>alora<small>COMMUNITY, TOGETHER</small></span></Link>
    <button className="mobile-menu" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
    <nav className={menuOpen ? 'main-nav open' : 'main-nav'} aria-label="Main navigation">{nav.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><Icon size={16} strokeWidth={1.7} /><span>{label}</span></NavLink>)}</nav>
    <div className="header-account">{!ready ? <button className="header-cta" disabled>Checking account…</button> : signedIn ? <button className="header-cta" onClick={() => void signOut().catch(error => setAccountError(error instanceof Error ? error.message : 'Could not sign out.'))}>Log out <ArrowUpRight size={15} /></button> : <button className="header-cta" onClick={() => setShowAccount(true)}>Sign in / Sign up <ArrowUpRight size={15} /></button>}</div>
    <Link className="header-cta" to="/postoffice">Leave a kind note <ArrowUpRight size={15} /></Link>
  </header>{showAccount && <AccountModal error={accountError} setError={setAccountError} onClose={() => setShowAccount(false)} />}{isPostOffice && <PostOfficeHolidayTrim />}</>
}

function Footer() {
  return <footer className="site-footer"><div className="footer-main"><Link className="brand footer-brand" to="/"><span className="brand-mark"><TreePine size={20} /></span><span>alora<small>COMMUNITY, TOGETHER</small></span></Link><p>A little warmth travels a long way.<br />Here’s to taking care of each other.</p><div className="footer-links"><Link to="/foodshare">FoodShare</Link><Link to="/winter-wedding-rescue">Wedding rescue</Link><Link to="/postoffice">Post Office</Link><Link to="/impact">Our impact</Link></div></div><div className="footer-bottom"><span>© 2026 Alora Community Project</span><span>Made with a little extra warmth <Heart size={12} fill="currentColor" /></span><Link to="/">Back to the top ↑</Link></div></footer>
}

function ChristmasCountdown() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const isChristmas = now.getMonth() === 11 && now.getDate() === 25
  const target = new Date(now.getFullYear() + Number(now.getMonth() === 11 && now.getDate() > 25), 11, 25)
  const seconds = Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 1000))
  const units = [
    ['Days', Math.floor(seconds / 86400)],
    ['Hours', Math.floor(seconds / 3600) % 24],
    ['Minutes', Math.floor(seconds / 60) % 60],
    ['Seconds', seconds % 60],
  ] as const

  return <section id="countdown" aria-labelledby="countdown-title" className="scroll-mt-4 border-y border-[#d8ae77] bg-[#782c37] text-[#fff2db]">
    <div className="wrap flex flex-col items-center justify-center gap-4 py-6 text-center md:flex-row md:gap-12 md:text-left">
      <TreePine size={38} strokeWidth={1.2} aria-hidden="true" className="hidden shrink-0 text-[#f4cc98] lg:block" />
      <div>
        <p className="text-sm font-semibold tracking-[.12em] text-[#f4cc98] uppercase">The most wonderful time</p>
        <h2 id="countdown-title" className="mt-1 font-display text-3xl leading-tight font-semibold sm:text-4xl">{isChristmas ? 'Merry Christmas!' : 'Countdown to Christmas'}</h2>
      </div>
      {!isChristmas && <div role="timer" aria-label="Time until Christmas" className="grid w-full max-w-[420px] grid-cols-4">
        {units.map(([label, value]) => <div key={label} className="min-w-0 px-1 text-center not-first:border-l not-first:border-[#f4cc98]/45 sm:px-3">
          <div className="font-display text-[clamp(2rem,5vw,3rem)] leading-none font-semibold tabular-nums">{String(value).padStart(2, '0')}</div>
          <div className="mt-2 text-sm text-[#f4cc98]">{label}</div>
        </div>)}
      </div>}
    </div>
  </section>
}

function Home() {
  const [heroImageFailed, setHeroImageFailed] = useState(false)

  return <div className="home-page">
    <section aria-labelledby="home-title" className="relative isolate flex min-h-[450px] items-center overflow-hidden bg-[#112b24] text-[#fff2d9] sm:min-h-[520px]">
      {heroImageFailed
        ? <TreePine aria-hidden="true" strokeWidth={.6} className="absolute right-[9%] bottom-8 size-56 text-[#53806c] sm:size-80" />
        : <img src={`${import.meta.env.BASE_URL}alora-winter-cabin.webp`} alt="" onError={() => setHeroImageFailed(true)} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-[64%_58%] md:object-[center_58%]" />}
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,#101e18fa_0%,#101e18de_38%,#101e1865_100%)] md:bg-[linear-gradient(90deg,#101e18ee_0%,#101e18b3_38%,transparent_84%)]" />
      <div className="wrap relative py-12 sm:py-16">
        <p className="inline-flex items-center gap-2 rounded-full border border-[#f4b4ab]/65 bg-[#782c37] px-3 py-1.5 text-sm font-bold tracking-[.1em] text-[#fff2db] uppercase"><Snowflake size={17} aria-hidden="true" /> Christmas in the neighbourhood</p>
        <h1 id="home-title" className="mt-4 font-display text-[clamp(3rem,7.5vw,7rem)] leading-[.92] font-semibold tracking-[-.045em]">Good things<br />find their way <em className="text-[#f1c589]">home.</em></h1>
        <p className="mt-5 max-w-[43ch] text-base leading-relaxed text-[#fff2df]">A little kindness can change someone’s whole season. Share a meal, send a note, or find a neighbour who could use a hand.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link className="inline-flex min-h-11 items-center gap-2 rounded-sm bg-[#efcd97] px-4 text-sm font-bold text-[#202d23]! hover:bg-[#ffe0ac]" to="/foodshare">Explore FoodShare <ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-[#e9bd83] bg-[#112b24] px-4 text-sm font-bold text-[#fff2d9]! hover:bg-[#294338]" to="/postoffice">Visit the Post Office <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
    <ChristmasCountdown />
    <section className="home-services wrap"><div className="section-heading"><div><p className="eyebrow">WAYS TO SHOW UP</p><h2>There’s more than one<br />way to <em>make a difference.</em></h2></div><p>Start wherever feels right.<br />We’ll meet you there.</p></div><div className="service-grid">
      <Link className="service-card service-food" to="/foodshare"><span className="service-icon"><HandHeart size={21} /></span><span className="service-number">01 / SHARE A MEAL</span><h3>FoodShare</h3><p>Pass along good food and help make sure a neighbour has what they need.</p><span className="service-link">Find or share food <ArrowUpRight size={15} /></span></Link>
      <Link className="service-card service-post" to="/postoffice"><span className="service-icon"><Mail size={21} /></span><span className="service-number">02 / SEND SOME WARMTH</span><h3>Winter Post Office</h3><p>Leave a little hope, share a wish, or ask your community for support.</p><span className="service-link">Write a note <ArrowUpRight size={15} /></span></Link>
      <Link className="service-card service-impact" to="/impact"><span className="service-icon"><Sparkles size={21} /></span><span className="service-number">03 / SEE WHAT WE CAN DO</span><h3>Our impact</h3><p>Every shared meal and thoughtful message adds to something bigger.</p><span className="service-link">Meet the community <ArrowUpRight size={15} /></span></Link>
    </div></section>
    <section className="home-board"><div className="home-board-inner wrap"><div className="board-preview-copy"><p className="eyebrow">PINNED WITH A LITTLE LOVE</p><h2>A few words can<br />make a <em>whole day.</em></h2><p>Read kind thoughts, winter wishes, and requests for a helping hand.</p><Link className="button button-light" to="/board">Read community notes <ArrowUpRight size={15} /></Link></div><div className="preview-papers" aria-label="A preview of colourful notes on the community board"><div className="preview-paper preview-blue"><span>HELP WANTED</span><b>Could use a warm coat, please ♡</b></div><div className="preview-paper preview-yellow"><span>KIND WORDS</span><b>You made it through. That matters.</b></div><div className="preview-paper preview-pink"><span>WINTER WISHES</span><b>Warmth, rest & something to look forward to ✦</b></div></div></div></section>
  </div>
}

const foodShareFlakes = Array.from({ length: 48 }, (_, i) => {
  const duration = 6 + ((i * 7) % 11) / 2
  const size = 2 + (i % 5) * .95
  return {
    left: `${(i * 31.73) % 100}%`,
    top: `${(i * 53.1) % 100}%`,
    width: size,
    height: size,
    opacity: .5 + (i % 5) * .1,
    animationDuration: `${duration}s`,
    animationDelay: `${-(i * 1.67) % duration}s`,
    '--flake-drift': `${(i % 2 ? 1 : -1) * (14 + (i % 7) * 8)}px`,
  } as CSSProperties
})

function FoodShareWinterHero() {
  const [snowing, setSnowing] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)

  return <section aria-labelledby="foodshare-title" className="relative isolate mb-5 grid overflow-hidden rounded-2xl bg-[#122b3a] text-[#f8fbff] shadow-[0_14px_36px_#17374625] md:min-h-[460px] md:items-center">
    <div className="relative z-10 min-w-0 px-5 pt-7 pb-6 sm:px-9 md:w-[55%] md:pt-11 md:pb-[72px] lg:px-12">
      <p className="flex items-center gap-2 text-sm font-semibold tracking-[.12em] text-[#cce7f4] uppercase"><HeartHandshake size={17} aria-hidden="true" /> FoodShare</p>
      <h1 id="foodshare-title" className="mt-4 font-[family-name:var(--serif)] text-[clamp(2.55rem,5.8vw,4.9rem)] leading-[1.04] font-medium tracking-[-.045em]">Good food<br /> goes <em className="text-[#f6d49c]">around.</em></h1>
      <p className="mt-4 max-w-[37ch] text-base leading-relaxed text-[#e7f2f6]">A meal shared is a little more than a meal. Find food nearby, offer what you can, and help good things find their next table.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <a href="#food-listings" className="inline-flex min-h-12 items-center gap-3 rounded-md border border-[#ffe9bb] bg-[#f6d49c] px-4 text-base font-bold text-[#193746]! shadow-md hover:bg-[#ffe6b8] focus-visible:outline-white">Find food nearby <ArrowDown size={18} aria-hidden="true" /></a>
      </div>
    </div>
    <div className="relative aspect-[1.55] overflow-hidden bg-linear-to-b from-[#243f53] to-[#567991] sm:aspect-[2.2] md:absolute md:inset-y-0 md:right-0 md:w-[84%] md:aspect-auto">
      {imageFailed
        ? <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-white">The winter scene couldn’t load.</p>
        : <img src={`${import.meta.env.BASE_URL}foodshare-neighborhood.webp`} onError={() => setImageFailed(true)} alt="Warmly lit houses on a snow-covered neighbourhood lane at dusk" width={762} height={506} className="absolute inset-0 h-full w-full object-cover object-[58%_54%]" />}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-b from-[#122b3a]/65 via-transparent to-transparent md:bg-[linear-gradient(90deg,#122b3a_0%,#122b3a_15%,#122b3aee_27%,#122b3a80_46%,transparent_68%)]" />
      {snowing && <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {foodShareFlakes.map((style, index) => <span key={index} style={style} className="foodshare-flake absolute rounded-full bg-white shadow-[0_0_4px_#e2f2ff]" />)}
      </div>}
    </div>
    <button type="button" aria-label="Snow" aria-pressed={snowing} onClick={() => setSnowing(value => !value)} className="group absolute bottom-2 left-3 z-20 inline-flex min-h-11 items-center rounded-full focus-visible:outline-white sm:bottom-3 sm:left-4">
      <span className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-sm font-bold shadow-md ${snowing ? 'border-white bg-[#cceafa] text-[#173746]' : 'border-[#e4eff5] bg-[#173647] text-white group-hover:bg-[#245167]'}`}><Snowflake size={15} aria-hidden="true" /> Snow</span>
    </button>
  </section>
}

function FoodShare() {
  const { idToken } = useAuth()
  const [query, setQuery] = useState('')
  const [saved, setSaved] = useState<string[]>([])
  const [interested, setInterested] = useState<string[]>([])
  const [interestSaving, setInterestSaving] = useState<string | null>(null)
  const [interestsByDonation, setInterestsByDonation] = useState<Record<string, DonationInterest[]>>({})
  const [showForm, setShowForm] = useState(false)
  const [showSignIn, setShowSignIn] = useState(false)
  const [signInForOffer, setSignInForOffer] = useState(false)
  const [signInError, setSignInError] = useState('')
  const [claimListing, setClaimListing] = useState<Listing | null>(null)
  const [myListings, setMyListings] = useState<Listing[] | null>(null)
  const [myClaims, setMyClaims] = useState<Listing[] | null>(null)
  const [actionError, setActionError] = useState('')
  const [listingError, setListingError] = useState('')
  const [apiState, setApiState] = useState<'loading' | 'live' | 'error' | 'unconfigured'>(donationsApiEnabled ? 'loading' : 'unconfigured')
  const [listings, setListings] = useState<Listing[]>([])
  const filtered = useMemo(() => listings.filter(item => `${item.title} ${item.type} ${item.place}`.toLowerCase().includes(query.toLowerCase())), [listings, query])
  useEffect(() => {
    if (!donationsApiEnabled) return
    let cancelled = false
    fetchDonations().then(donations => {
      if (!cancelled) { setListings(donations.map(listingFromDonation)); setApiState('live') }
    }).catch(() => {
      if (!cancelled) { setListings([]); setApiState('error') }
    })
    return () => { cancelled = true }
  }, [])
  function openOfferForm() {
    if (!donationsApiEnabled) { setActionError('FoodShare is not connected to AWS yet. Configure the Donations API before posting or claiming food.'); return }
    setListingError('')
    setSignInError('')
    if (donationsApiEnabled && !idToken) { setSignInForOffer(true); setShowSignIn(true); return }
    setShowForm(true)
  }
  async function claimOffering(claimType: 'individual' | 'ngo') {
    if (!claimListing) return
    setActionError('')
    try {
      await claimDonation(claimListing.id, idToken, claimType)
      setListings(current => current.filter(item => item.id !== claimListing.id))
      setClaimListing(null)
      setActionError('Claim confirmed. This food is now reserved and no longer appears in the available list.')
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Could not claim this offering.') }
  }
  async function expressInterest(item: Listing) {
    if (!idToken) {
      setSignInForOffer(false)
      setSignInError('Sign in first. Sharing interest lets the food giver see your confirmed email; it does not reserve the food.')
      setShowSignIn(true)
      return
    }
    setInterestSaving(item.id)
    setActionError('')
    try {
      const message = await expressDonationInterest(item.id, idToken)
      setInterested(current => current.includes(item.id) ? current : [...current, item.id])
      setActionError(`${message} This does not reserve the offering.`)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not share your interest.')
    } finally { setInterestSaving(null) }
  }
  async function loadDonationInterests(item: Listing) {
    if (!idToken) return
    try {
      const interests = await fetchDonationInterests(item.id, idToken)
      setInterestsByDonation(current => ({ ...current, [item.id]: interests }))
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not load interested neighbours.')
    }
  }
  async function showMyListings() {
    if (!idToken) { setSignInForOffer(false); setSignInError('Sign in, then select “My offerings” again.'); setShowSignIn(true); return }
    setActionError('')
    try {
      const mine = await fetchMyDonations(idToken)
      setMyListings(mine.map(listingFromDonation))
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Could not load your offerings.') }
  }
  async function showMyClaims() {
    if (!idToken) { setSignInForOffer(false); setSignInError('Sign in to view food you have claimed.'); setShowSignIn(true); return }
    try { setMyClaims((await fetchMyClaims(idToken)).map(listingFromDonation)) }
    catch (error) { setActionError(error instanceof Error ? error.message : 'Could not load your claims.') }
  }
  async function markRescueComplete(listing: Listing) {
    try {
      const result = await completeDonation(listing.id, idToken)
      const updated = listingFromDonation(result.donation)
      setMyListings(current => current?.map(item => item.id === listing.id ? updated : item) || null)
      setMyClaims(current => current?.map(item => item.id === listing.id ? updated : item) || null)
      setActionError(result.message)
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Could not mark the pickup complete.') }
  }
  async function addListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setListingError('')
    const preparedAt = new Date(String(form.get('preparedAt')))
    const deadline = new Date(String(form.get('collectionDeadline')))
    const draft: DonationDraft = {
      title: String(form.get('title')).trim(),
      sourceType: String(form.get('sourceType')),
      category: String(form.get('category')).trim(),
      quantity: Number(form.get('quantity')),
      unit: String(form.get('unit')),
      preparedAt: preparedAt.toISOString(),
      collectionDeadline: deadline.toISOString(),
      storageMethod: String(form.get('storageMethod')),
      safetyNotes: String(form.get('safetyNotes')).trim(),
      allergens: String(form.get('allergens')).split(',').map(value => value.trim()).filter(Boolean),
      dietaryTags: String(form.get('dietaryTags')).split(',').map(value => value.trim()).filter(Boolean),
      location: { locality: String(form.get('locality')).trim(), region: String(form.get('region')).trim() },
    }
    try {
      if (!idToken) { setShowForm(false); setShowSignIn(true); return }
      const created = await createDonation(draft, idToken)
      setListings(current => [listingFromDonation(created), ...current])
      setShowForm(false)
      setQuery('')
    } catch (error) {
      setListingError(error instanceof Error ? error.message : 'The offering could not be saved. Please try again.')
    }
  }
  return <div className="subpage wrap"><FoodShareWinterHero />
    <section className="food-guide"><div><span>01</span><b>Find something good</b><small>Browse nearby community offerings.</small></div><ArrowRight /><div><span>02</span><b>Reach out or share</b><small>Connect with a neighbour or post an offering.</small></div><ArrowRight /><div><span>03</span><b>Pass the warmth on</b><small>Take what you need. Give when you can.</small></div></section>
    <section id="food-listings" className="listings-section"><div className="section-heading"><div><p className="eyebrow">FROM YOUR NEIGHBOURS</p><h2>On the table <em>today.</em></h2></div><div>{donationsApiEnabled && <><button className="button button-light" onClick={showMyClaims}>My claims</button> <button className="button button-light" onClick={showMyListings}>My offerings</button></>} <button className="button button-green" onClick={openOfferForm}>Offer food <ArrowUpRight size={15} /></button></div></div><div className="listing-toolbar"><label className="search-field"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search food or neighbourhood" aria-label="Search food or neighbourhood" /></label><span><span className="live-dot" /> {apiState === 'loading' ? 'Loading offerings' : `${filtered.length} community offerings`}</span></div>{actionError && <p className="api-notice" role="alert">{actionError}</p>}{apiState === 'unconfigured' && <p className="api-notice" role="status">FoodShare is not connected to the shared AWS API. No sample or device-only food posts are shown.</p>}{apiState === 'error' && <p className="api-notice" role="status">FoodShare could not reach its shared API. Please refresh to try again.</p>}{apiState === 'loading' && <p className="api-notice" role="status">Loading shared community offerings…</p>}<div className="listing-grid">{filtered.map(item => <article className={`listing-card listing-${item.color}`} key={item.id}><div className="listing-card-top"><span>{item.type}</span><button className={saved.includes(item.id) ? 'save-button saved' : 'save-button'} onClick={() => setSaved(current => saved.includes(item.id) ? current.filter(id => id !== item.id) : [...current, item.id])} aria-label={saved.includes(item.id) ? 'Remove saved item' : 'Save item'}><Heart size={17} fill={saved.includes(item.id) ? 'currentColor' : 'none'} /></button></div><h3>{item.title}</h3><p className="listing-amount"><PackageCheck size={15} /> {item.amount}</p><div className="listing-meta"><span><MapPin size={14} />{item.place}</span><span><Clock3 size={14} />{item.date}</span></div><button className="listing-connect" disabled={!donationsApiEnabled} onClick={() => { if (!idToken) { setSignInForOffer(false); setShowSignIn(true); setSignInError('Sign in or create an account, then select Claim food again.') } else setClaimListing(item) }}>Claim food <ArrowUpRight size={14} /></button><button className="listing-connect" disabled={!donationsApiEnabled || interestSaving === item.id} onClick={() => void expressInterest(item)}>{interested.includes(item.id) ? 'Interest shared' : interestSaving === item.id ? 'Sharing…' : 'I’m interested · share email'} <ArrowUpRight size={14} /></button></article>)}</div>{filtered.length === 0 && apiState !== 'loading' && <p className="no-results">{apiState === 'error' ? 'The shared offerings could not be loaded. Try refreshing the page.' : 'No offerings match that search. Try another word or check back soon.'}</p>}</section>
    {showSignIn && <SignInModal title="Sign in to FoodShare." onClose={() => { setShowSignIn(false); setSignInError('') }} onSignedIn={() => { setShowSignIn(false); if (signInForOffer) setShowForm(true) }} error={signInError} setError={setSignInError} />}
    {claimListing && <Modal title="Claim this food?" subtitle="Claiming immediately reserves the offering and removes it from the public available list. Choose the account type you’re claiming as." onClose={() => setClaimListing(null)}><p><b>{claimListing.title}</b></p><button className="button button-green" onClick={() => void claimOffering('individual')}>Claim as an individual <ArrowUpRight size={15} /></button><button className="button button-light" onClick={() => void claimOffering('ngo')}>Claim as a verified NGO <ArrowUpRight size={15} /></button>{actionError && <p className="api-notice" role="alert">{actionError}</p>}</Modal>}
    {myListings && <Modal title="Your FoodShare offerings" subtitle="Both you and the claimer confirm collection before a rescue is marked complete." onClose={() => setMyListings(null)}>{actionError && <p className="api-notice" role="status">{actionError}</p>}{myListings.length ? myListings.map(item => <div className="posted-reply" key={item.id}><b>{item.title}</b><p>Status: {item.status || 'available'}</p>{item.claimantEmail && <p>Claimed by <a href={`mailto:${item.claimantEmail}`}>{item.claimantEmail}</a></p>}{item.status === 'available' && <><button className="listing-connect" onClick={() => void loadDonationInterests(item)}>View interested neighbours</button>{interestsByDonation[item.id]?.length ? interestsByDonation[item.id].map(interest => <p key={`${item.id}-${interest.requestedAt}`}>Interested: <a href={`mailto:${interest.requesterEmail}`}>{interest.requesterEmail}</a></p>) : interestsByDonation[item.id] ? <p>No one has shared interest yet.</p> : null}</>}{item.status === 'claimed' && (item.giverPickupConfirmedAt ? <p>You confirmed pickup; waiting for the claimer.</p> : <button className="listing-connect" onClick={() => void markRescueComplete(item)}>Confirm pickup received</button>)}</div>) : <p>You haven’t posted any offerings yet.</p>}</Modal>}
    {myClaims && <Modal title="Food you claimed" subtitle="Both you and the giver confirm collection before a rescue is marked complete." onClose={() => setMyClaims(null)}>{actionError && <p className="api-notice" role="status">{actionError}</p>}{myClaims.length ? myClaims.map(item => <div className="posted-reply" key={item.id}><b>{item.title}</b><p>Status: {item.status}</p>{item.donorEmail && <p>Food giver: <a href={`mailto:${item.donorEmail}`}>{item.donorEmail}</a></p>}{item.status === 'claimed' && (item.claimerPickupConfirmedAt ? <p>You confirmed collection; waiting for the giver.</p> : <button className="listing-connect" onClick={() => void markRescueComplete(item)}>Confirm food collected</button>)}</div>) : <p>You haven’t claimed any offerings.</p>}</Modal>}
    {showForm && <Modal title="Share something good." subtitle="Tell your neighbours what you have to offer." onClose={() => { setShowForm(false); setListingError('') }}><form className="modal-form" onSubmit={addListing}><label>What are you sharing?<input name="title" required maxLength={120} placeholder="A few fresh loaves" /></label><label>Type of offering<input name="category" required maxLength={80} placeholder="Prepared meals, produce, bakery…" /></label><label>Who is sharing?<select name="sourceType"><option value="household">Household</option><option value="restaurant">Restaurant</option><option value="wedding">Wedding</option><option value="event">Event</option><option value="caterer">Caterer</option><option value="other">Other</option></select></label><div className="form-row"><label>Quantity<input name="quantity" type="number" min="0.01" step="any" required placeholder="4" /></label><label>Unit<select name="unit"><option value="items">Items</option><option value="servings">Servings</option><option value="kg">Kilograms</option><option value="boxes">Boxes</option></select></label></div><div className="form-row"><label>Locality<input name="locality" required maxLength={100} placeholder="Your town or neighbourhood" /></label><label>Region<input name="region" required maxLength={100} placeholder="State or region" /></label></div><label>Storage method<select name="storageMethod"><option value="ambient">Room temperature</option><option value="chilled">Chilled</option><option value="frozen">Frozen</option><option value="insulated">Insulated</option><option value="other">Other</option></select></label><div className="form-row"><label>Prepared at<input name="preparedAt" type="datetime-local" defaultValue={toLocalDateTime(new Date())} required /></label><label>Collect by<input name="collectionDeadline" type="datetime-local" defaultValue={toLocalDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000))} required /></label></div><label>Allergens <span className="optional">(optional, comma-separated)</span><input name="allergens" maxLength={2000} placeholder="Peanuts, milk" /></label><label>Dietary tags <span className="optional">(optional, comma-separated)</span><input name="dietaryTags" maxLength={2000} placeholder="Vegetarian, gluten-free" /></label><label>Food safety notes <span className="optional">(optional)</span><textarea name="safetyNotes" maxLength={1000} rows={2} placeholder="Storage or handling details" /></label>{listingError && <p className="api-notice" role="alert">{listingError}</p>}<button className="button button-green" type="submit">Post offering <ArrowUpRight size={15} /></button></form></Modal>}
  </div>
}

function Modal({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => { function onKey(event: KeyboardEvent) { if (event.key === 'Escape') onClose() } window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey) }, [onClose])
  return <div className="modal-scrim" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="modal-card" role="dialog" aria-modal="true" aria-label={title}><button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button><p className="eyebrow"><Snowflake size={13} /> A LITTLE SOMETHING FROM THE COMMUNITY</p><h2>{title}</h2><p className="modal-subtitle">{subtitle}</p>{children}</section></div>
}

function SignInModal({ title, onClose, onSignedIn, error, setError }: { title: string; onClose: () => void; onSignedIn: () => void; error: string; setError: (value: string) => void }) {
  const { signInWithPassword } = useAuth()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const form = new FormData(event.currentTarget)
    try { await signInWithPassword(String(form.get('email')), String(form.get('password'))); setError(''); onSignedIn() }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Sign-in failed. Try again.') }
  }
  return <Modal title={title} subtitle="Use your confirmed Alora account. Your password stays only in this sign-in request." onClose={onClose}><form className="modal-form" onSubmit={submit}><label>Email address<input name="email" type="email" autoComplete="username" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="api-notice" role="alert">{error}</p>}<button className="button button-green" type="submit">Sign in <ArrowUpRight size={15} /></button></form></Modal>
}

function AccountModal({ error, setError, onClose }: { error: string; setError: (value: string) => void; onClose: () => void }) {
  const { signInWithPassword, signInWithGoogle, googleEnabled, googleError, clearGoogleError } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup' | 'confirm'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    try {
      if (mode === 'signin') {
        await signInWithPassword(String(form.get('email')), String(form.get('password'))); onClose(); return
      }
      if (mode === 'signup') {
        const nextEmail = String(form.get('email')).trim()
        const nextPassword = String(form.get('password'))
        await register(nextEmail, nextPassword, String(form.get('fullName')).trim())
        setEmail(nextEmail); setPassword(nextPassword); setMode('confirm'); setNotice('Check your inbox for the Cognito confirmation code.'); return
      }
      await confirmRegistration(email, String(form.get('code')).trim())
      await signInWithPassword(email, password); onClose()
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not complete the account request.') }
  }
  return <Modal title={mode === 'signup' ? 'Create your Alora account.' : mode === 'confirm' ? 'Confirm your email.' : 'Welcome back.'} subtitle={mode === 'signup' ? 'Use a verified email to help neighbours connect safely.' : mode === 'confirm' ? `Enter the code sent to ${email}.` : 'Sign in to manage offerings, claims, and community posts.'} onClose={onClose}>{mode === 'signin' && googleEnabled && <button className="button button-light google-signin-button" type="button" onClick={() => { clearGoogleError(); void signInWithGoogle().catch(issue => setError(issue instanceof Error ? issue.message : 'Could not start Google sign-in.')) }}>Continue with Google <ArrowUpRight size={15} /></button>}{mode === 'signin' && googleError && <p className="api-notice" role="alert">{googleError}</p>}<form className="modal-form" onSubmit={submit}>{mode === 'signup' && <label>Your name<input name="fullName" autoComplete="name" required maxLength={100} /></label>}{mode !== 'confirm' ? <><label>Email address<input name="email" type="email" autoComplete="email" required onChange={event => setEmail(event.target.value)} /></label><label>Password<input name="password" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={10} required onChange={event => setPassword(event.target.value)} /></label></> : <label>Email confirmation code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>}{notice && <p className="api-notice" role="status">{notice}</p>}{error && <p className="api-notice" role="alert">{error}</p>}<button className="button button-green" type="submit">{mode === 'signup' ? 'Create account' : mode === 'confirm' ? 'Confirm and sign in' : 'Sign in'} <ArrowUpRight size={15} /></button></form>{mode !== 'confirm' && <button className="quiet-link" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setNotice('') }}>{mode === 'signin' ? 'New to Alora? Create an account' : 'Already have an account? Sign in'}</button>}</Modal>
}

function OAuthCallback() {
  const { googleError, googleEnabled, signInWithGoogle } = useAuth()
  return <section className="subpage wrap oauth-callback" aria-live="polite"><p className="eyebrow">ALORA ACCOUNT</p><h1>{googleError ? 'Sign-in paused.' : 'Finishing sign-in…'}</h1>{googleError && <><p className="api-notice" role="alert">{googleError}</p>{googleEnabled && <button className="button button-green" onClick={() => void signInWithGoogle()}>Try Google again <ArrowUpRight size={15} /></button>}</>}</section>
}

function Unsubscribe() {
  const { search } = useLocation()
  const [message, setMessage] = useState('Use the button below to stop weekly impact emails.')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const token = new URLSearchParams(search).get('token') || ''
  useEffect(() => {
    if (!subscriptionsApiEnabled || !token) { setError('This unsubscribe link is incomplete or expired.'); return }
  }, [token])
  async function unsubscribe() {
    setError('')
    try { setMessage(await unsubscribeFromUpdates(token)); setDone(true) }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not unsubscribe this email.') }
  }
  return <section className="subpage wrap oauth-callback"><p className="eyebrow">ALORA EMAIL PREFERENCES</p><h1>{error ? 'We couldn’t update that.' : 'Your email preferences.'}</h1>{error ? <p className="api-notice" role="alert">{error}</p> : <p className="api-notice" role="status">{message}</p>}{!done && !error && <button className="button button-light" onClick={() => void unsubscribe()}>Unsubscribe from weekly updates</button>}<Link className="button button-green" to="/">Back to Alora <ArrowUpRight size={15} /></Link></section>
}

function PostOffice({ community = false }: { community?: boolean }) {
  const { idToken } = useAuth()
  const [ownerId] = useState(getPostOfficeOwnerId)
  const board = community ? 'community' : 'postoffice'
  const [notes, setNotes] = useState<Note[]>(() => readSavedNotes(board, ownerId))
  const [filter, setFilter] = useState<Category | 'all'>('all')
  const [opened, setOpened] = useState<Note | null>(null)
  const [compose, setCompose] = useState(false)
  const [sleighFlying, setSleighFlying] = useState(false)
  const [wishTreeGlowing, setWishTreeGlowing] = useState(false)
  const [sleighImageFailed, setSleighImageFailed] = useState(false)
  const [wishImageFailed, setWishImageFailed] = useState(false)
  const [mailFlight, setMailFlight] = useState<LetterFlight | null>(null)
  const [mailboxRattle, setMailboxRattle] = useState(false)
  const mailboxRef = useRef<HTMLDivElement>(null)
  const flightLetterRef = useRef<HTMLDivElement>(null)
  const [remoteEnabled, setRemoteEnabled] = useState(postOfficeApiEnabled)
  const [showSignIn, setShowSignIn] = useState(false)
  const [signInForCompose, setSignInForCompose] = useState(false)
  const [signInError, setSignInError] = useState('')
  const [reply, setReply] = useState('')
  const [author, setAuthor] = useState('')
  const [toast, setToast] = useState('')
  const visible = useMemo(() => filter === 'all' ? notes : notes.filter(note => note.category === filter), [filter, notes])
  const boardCategories = community ? (['help', 'offer'] as Category[]) : categoryOrder.filter(category => category !== 'offer')
  useEffect(() => {
    if (!postOfficeApiEnabled) { setRemoteEnabled(false); return }
    let cancelled = false
    fetchPostOfficeNotes(filter, board).then(remoteNotes => {
      if (!cancelled) { setNotes(remoteNotes.map(note => ({ ...note, board }))); setRemoteEnabled(true) }
    }).catch(() => {
      if (!cancelled) setRemoteEnabled(false)
    })
    return () => { cancelled = true }
  }, [filter, board])
  useEffect(() => {
    if (!remoteEnabled) saveNotes(board, notes)
  }, [board, notes, remoteEnabled])
  async function pinDeliveredLetter(draft: PostOfficeDraft) {
    let fresh: Note = { id: String(Date.now()), ...draft, date: 'Just now', likes: 0, replies: [], ownerId, localOnly: true }
    let savedLocally = !remoteEnabled
    if (remoteEnabled) {
      try { fresh = await createPostOfficeNote(draft, idToken) }
      catch { setRemoteEnabled(false); savedLocally = true }
    }
    setNotes(current => [fresh, ...current]); setFilter('all'); setMailboxRattle(true)
    setTimeout(() => setMailboxRattle(false), 520)
    setToast(savedLocally ? 'AWS is unavailable. Your letter is saved on this device.' : 'Your letter has arrived and is pinned on the board.')
    setTimeout(() => setToast(''), 3200)
    requestAnimationFrame(() => document.getElementById('winter-board')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  useEffect(() => {
    if (!mailFlight) return
    const letter = flightLetterRef.current
    const mailbox = mailboxRef.current
    if (!letter || !mailbox) return
    const targetRect = (mailbox.querySelector<HTMLElement>('.postbox-slot') || mailbox).getBoundingClientRect()
    const width = window.innerWidth
    const height = window.innerHeight
    const target = { x: targetRect.left + targetRect.width / 2, y: targetRect.top + targetRect.height / 2 + 144 }
    const center = { x: width / 2, y: height / 2 }
    const radiusX = Math.max(42, width / 2 - 64)
    const radiusY = Math.max(42, height / 2 - 50)
    const goldenRatio = (1 + Math.sqrt(5)) / 2
    const spiralTurns = 2
    const startAngle = -Math.PI / 2
    const endAngle = startAngle + spiralTurns * Math.PI * 2
    const points = [{ x: mailFlight.startX, y: mailFlight.startY }]
    const spiralSamples = 112
    for (let index = 0; index <= spiralSamples; index += 1) {
      const progress = index / spiralSamples
      const angle = startAngle + (endAngle - startAngle) * progress
      const radius = .99 * Math.pow(goldenRatio, (angle - endAngle) / (Math.PI / 2))
      points.push({ x: center.x + radiusX * radius * Math.cos(angle), y: center.y + radiusY * radius * Math.sin(angle) })
    }
    const spiralEnd = points[points.length - 1]
    const beforeEnd = points[points.length - 2]
    const tangent = { x: spiralEnd.x - beforeEnd.x, y: spiralEnd.y - beforeEnd.y }
    const tangentLength = Math.hypot(tangent.x, tangent.y) || 1
    const controlOne = { x: spiralEnd.x + tangent.x / tangentLength * 86, y: spiralEnd.y + tangent.y / tangentLength * 86 }
    const controlTwo = { x: target.x - 54, y: target.y }
    const tailSamples = 20
    for (let index = 1; index <= tailSamples; index += 1) {
      const t = index / tailSamples
      const inverse = 1 - t
      points.push({
        x: inverse ** 3 * spiralEnd.x + 3 * inverse ** 2 * t * controlOne.x + 3 * inverse * t ** 2 * controlTwo.x + t ** 3 * target.x,
        y: inverse ** 3 * spiralEnd.y + 3 * inverse ** 2 * t * controlOne.y + 3 * inverse * t ** 2 * controlTwo.y + t ** 3 * target.y,
      })
    }
    const insertionStart = points.length - 1
    const insertionSamples = 16
    for (let index = 1; index <= insertionSamples; index += 1) {
      points.push({ x: target.x, y: target.y + 30 * index / insertionSamples })
    }
    const pathOffsetY = 98
    for (const point of points) point.y += pathOffsetY
    const frames: Keyframe[] = points.map((point, index) => {
      const previous = points[Math.max(0, index - 1)]
      const next = points[Math.min(points.length - 1, index + 1)]
      const angle = Math.atan2(next.y - previous.y, next.x - previous.x) * 180 / Math.PI
      const insertionProgress = index < insertionStart ? 0 : (index - insertionStart) / insertionSamples
      const enteringBox = index >= insertionStart
      return {
        transform: `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${angle}deg) scale(${enteringBox ? 1 - insertionProgress * .94 : 1})`,
        opacity: index === 0 ? 0 : insertionProgress > .82 ? Math.max(0, (1 - insertionProgress) / .18) : 1,
        offset: index / (points.length - 1),
        easing: 'linear',
      }
    })
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animation = letter.animate(frames, { duration: reducedMotion ? 80 : 3800, fill: 'forwards' })
    animation.onfinish = () => { void pinDeliveredLetter(mailFlight.draft); setMailFlight(null) }
    return () => animation.cancel()
  }, [mailFlight, remoteEnabled])
  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const rect = event.currentTarget.getBoundingClientRect()
    const category = String(form.get('category')) as Category | 'offer'
    const draft: PostOfficeDraft = { category, message: String(form.get('message')).trim(), author: String(form.get('author')).trim() || 'A neighbour', board: community ? 'community' : 'postoffice' }
    if (remoteEnabled && (community || category === 'help' || category === 'offer') && !idToken) { setCompose(false); setSignInForCompose(true); setShowSignIn(true); setSignInError('Sign in first, then write your request or offer.'); return }
    setCompose(false)
    setMailFlight({ draft, startX: rect.left + rect.width / 2, startY: rect.top + rect.height / 2 })
    document.documentElement.style.scrollBehavior = 'auto'
    window.scrollTo(0, 0)
    requestAnimationFrame(() => { document.documentElement.style.scrollBehavior = '' })
  }
  async function likeNote(note: Note) {
    if (note.liked) return
    let updated: Note = { ...note, liked: true, likes: note.likes + 1 }
    if (remoteEnabled) {
      if (!idToken) { setOpened(null); setSignInForCompose(false); setShowSignIn(true); setSignInError('Sign in first, then like this note.'); return }
      try { updated = await likePostOfficeNote(note.id, idToken) }
      catch { setRemoteEnabled(false) }
    }
    setNotes(current => current.map(item => item.id === note.id ? updated : item))
    setOpened(updated)
  }
  function deleteNote(note: Note) {
    if (!note.localOnly || note.ownerId !== ownerId) return
    setNotes(current => current.filter(item => item.id !== note.id))
    setOpened(null)
    setToast('Your note has been deleted from this device.')
    setTimeout(() => setToast(''), 2800)
  }
  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!opened || !reply.trim()) return
    const requiresSignIn = community || opened.category === 'help' || opened.category === 'offer'
    if (remoteEnabled && requiresSignIn && !idToken) { setOpened(null); setSignInForCompose(false); setShowSignIn(true); setSignInError('Sign in first, then reply to this request or offer.'); return }
    let updated = { ...opened, replies: [...opened.replies, `${author.trim() || 'A neighbour'}: ${reply.trim()}`] }
    if (remoteEnabled) {
      try { updated = await replyToPostOfficeNote(opened.id, author.trim() || 'A neighbour', reply.trim(), idToken, requiresSignIn) }
      catch { setRemoteEnabled(false) }
    }
    setNotes(current => current.map(note => note.id === opened.id ? updated : note)); setOpened(updated); setReply(''); setToast('Your kind reply has been added.'); setTimeout(() => setToast(''), 2800)
  }
  const title = community ? 'Neighbourhood help exchange' : 'The Winter Post Office'
  return <div className={`subpage wrap ${community ? 'community-page' : 'postoffice-page'}`}><section className={`subpage-hero post-hero ${community ? 'community-hero' : ''}`}><div><p className="eyebrow">{community ? 'VERIFIED NEIGHBOURS, PRACTICAL HELP' : <><Mail size={14} /> A LITTLE SPACE FOR BIG-HEARTED MESSAGES</>}</p><h1>{community ? <>Give a hand.<br /><em>Ask for help.</em></> : <>Send kindness.<br /><em>Receive hope.</em></>}</h1><p className="intro">{community ? 'Offer something useful or post a request. Sign in so neighbours can see each post comes from a confirmed account.' : 'Leave a note, share a little hope, or let someone know they’re not alone. Choose a kindness category to post or reply without showing your identity.'}</p><button className="button button-green" onClick={() => setCompose(true)}>{community ? 'Post a request or offer' : 'Write an anonymous note'} <ArrowUpRight size={15} /></button></div>{community ? <div className="community-purpose"><h2>Two kinds of posts</h2><p><b>Help wanted</b> — a specific request from a signed-in neighbour.</p><p><b>Things to share</b> — an item or time you can offer, posted from a confirmed account.</p><small>Posts show a verified-account marker. They do not expose your email address.</small></div> : <div className="post-hero-art"><div ref={mailboxRef} className={mailboxRattle ? "postbox-shape receiving" : "postbox-shape"}><div className="postbox-cap"/><div className="postbox-slot"/><div className="postbox-symbol">✳</div><small>LETTERS<br />FOR EVERYONE</small></div><span className="postbox-caption">✳ A WARM WELCOME AWAITS</span></div>}</section>
    {!community && <div className="postoffice-sleigh-row"><span>✳ A LITTLE WINTER MAGIC, ON ITS WAY</span><button className={`postoffice-sleigh min-h-11${sleighFlying ? ' flying' : ''}`} type="button" onClick={() => setSleighFlying(true)} onAnimationEnd={() => setSleighFlying(false)} aria-label="Send Santa and the reindeer flying across the Post Office">{sleighImageFailed ? <Sparkles size={36} className="mx-auto text-[#782c37]" aria-hidden="true" /> : <img src={SantaReindeer} alt="" onError={() => setSleighImageFailed(true)} />}</button></div>}
    <section className="board-area" id="winter-board"><div className="board-title"><div><p className="eyebrow">PINNED WITH A LITTLE LOVE</p><h2>{title}<span>.</span></h2><p>Take a peek at the category. Open a note when it calls to you.</p>{postOfficeApiEnabled && !remoteEnabled && <p className="api-notice">The shared board is offline. New notes, likes, and replies are saved on this device.</p>}</div><div className="board-live"><span className="live-dot" /> THE BOARD IS OPEN</div></div>
      <div className="board-filters" role="group" aria-label="Filter community notes"><button className={filter === 'all' ? 'filter-chip active' : 'filter-chip'} onClick={() => setFilter('all')}>{community ? 'All posts' : 'All notes'} <span>{notes.length}</span></button>{boardCategories.map(category => <button key={category} className={`filter-chip ${filter === category ? 'active' : ''}`} onClick={() => setFilter(category)}><i className={`category-dot ${categories[category].color}`} />{categories[category].label}</button>)}</div>
      <div className="cork-board"><div className="cork-texture" aria-hidden="true"/><div className="scattered-notes">{visible.map((note, index) => <button key={note.id} className={`pinned-note paper-${categories[note.category].color}`} onClick={() => setOpened(note)} style={{ '--turn': `${[-5, 3, -2, 4, 1, -4, 5, -1][index % 8]}deg`, '--lift': `${[-8, 11, -4, 8, -11, 4, 10, -6][index % 8]}px`, '--layer': index % 4 } as CSSProperties} aria-label={`Open ${categories[note.category].label} note from ${note.author}`}><span className="pushpin" aria-hidden="true"/><span className="pinned-label"><b>{categories[note.category].icon}</b>{categories[note.category].label}</span><span className="pinned-read">Open to read <ArrowUpRight size={13} /></span></button>)}</div>{visible.length === 0 && <div className="board-empty"><Snowflake /><b>No notes in this corner yet.</b><span>Be the first to leave a little warmth.</span><button onClick={() => setCompose(true)}>Write a note <ArrowRight size={14} /></button></div>}</div>
      <div className="board-bottom-note"><span><Sparkles size={14} /> A little reminder: kindness is always in season.</span><button className="quiet-link" onClick={() => setCompose(true)}>Have something to share? <b>Leave a note <ArrowUpRight size={14} /></b></button></div>
    </section>
    {!community && <section className="post-how"><div><p className="eyebrow">SMALL NOTES, BIG FEELING</p><h2>Kindness finds<br />its way <em>around.</em></h2><p>Pick a colour that feels like you. Write from the heart. Someone out there might need to read it today.</p></div><div className="post-steps"><div><span>01</span><b>Choose your colour</b><small>Ask, encourage, wish, write, or say thanks.</small></div><div><span>02</span><b>Write from the heart</b><small>A few words can mean more than you know.</small></div><div><span>03</span><b>Pin it for everyone</b><small>Your neighbours can open and reply to your note.</small></div></div></section>}
    {!community && <section className="postoffice-winter-wish" aria-label="Interactive winter lights"><div><p className="eyebrow"><Snowflake size={14} /> A LITTLE WINTER MAGIC</p><h2>Make a little <em>wish.</em></h2><p>Tap the picture to make the lights glow.</p></div><button className={`postoffice-wish-tree${wishTreeGlowing ? ' glowing' : ''}`} type="button" onClick={() => setWishTreeGlowing(value => !value)} aria-pressed={wishTreeGlowing} aria-label={wishTreeGlowing ? 'Turn off the winter lights' : 'Light up the winter scene'}>{wishImageFailed ? <Mail className="mx-auto text-[#f4cc98]" size={28} aria-hidden="true" /> : <img src={`${import.meta.env.BASE_URL}christmas-post-desk.webp`} alt="Envelopes with cranberry ribbon and evergreen sprigs on a warmly lit desk" onError={() => setWishImageFailed(true)} />}<span aria-hidden="true">✦</span></button></section>}
    {mailFlight && <div ref={flightLetterRef} className="post-letter-flight" aria-hidden="true"><div className="post-letter-paper"><span className="post-letter-stamp">✦</span><small>ALORA WINTER POST</small><b>Dear neighbours,</b><i/><i/><i/></div></div>}
    {showSignIn && <SignInModal title="Sign in to the Post Office." onClose={() => setShowSignIn(false)} onSignedIn={() => { setShowSignIn(false); if (signInForCompose) setCompose(true) }} error={signInError} setError={setSignInError} />}
    {compose && <Modal title={community ? 'Post to the help exchange.' : 'Write a letter to a neighbour.'} subtitle={community ? 'Your email stays private; the post carries a verified-account marker.' : 'Kindness, wishes, gratitude, and open letters can be posted anonymously. Help requests need a confirmed account.'} onClose={() => setCompose(false)}><form className="modal-form letter-form" onSubmit={postNote}><div className="category-field"><span className="category-field-title">{community ? 'What are you posting?' : 'Choose a note category'}</span><div className="category-picker" role="radiogroup" aria-label={community ? 'Choose what to post' : 'Choose a note category'}>{boardCategories.map((category, index) => <label className="category-choice" key={category}><input type="radio" name="category" value={category} defaultChecked={index === 0} required /><CategoryIcon category={category} /><span>{categories[category].label}</span></label>)}</div></div><label>{community ? 'Details' : 'Your message'}<textarea name="message" required maxLength={280} placeholder={community ? 'Describe what you need or can offer…' : 'Dear neighbours…'} rows={5} /><small>{community ? 'Be specific, kind, and safe · up to 280 characters' : 'No account or name is needed for kindness notes · up to 280 characters'}</small></label>{community && <label>Display name<input name="author" maxLength={32} placeholder="Your name" required /></label>}{!community && <label>Sign your letter <span className="optional">(optional)</span><input name="author" maxLength={32} placeholder="A friendly neighbour" /></label>}<button className="button button-green" type="submit">{community ? 'Post to the board' : 'Seal & send letter'} <ArrowUpRight size={15} /></button></form></Modal>}
    {opened && <Modal title={categories[opened.category].label} subtitle={`Pinned by ${opened.author} · ${opened.date}`} onClose={() => setOpened(null)}><div className={`opened-paper paper-${categories[opened.category].color}`}><span className="opened-paper-pin"/><p>{opened.message}</p></div><div className="opened-note-toolbar"><button className={`like-note${opened.liked ? ' liked' : ''}`} onClick={() => likeNote(opened)} aria-pressed={Boolean(opened.liked)} aria-label={opened.liked ? 'Unlike this note' : 'Like this note'}><Heart size={16} fill={opened.liked ? 'currentColor' : 'none'} /> {opened.likes} kind thoughts</button><span>{opened.replies.length ? `${opened.replies.length} ${opened.replies.length === 1 ? 'reply' : 'replies'}` : 'A little reply can mean a lot'}</span>{opened.localOnly && opened.ownerId === ownerId && <button type="button" className="delete-note" onClick={() => deleteNote(opened)}><Trash2 size={14} /> Delete note</button>}</div>{opened.replies.map((item, index) => <p className="posted-reply" key={index}>{item}</p>)}<form className="reply-form" onSubmit={sendReply}><label htmlFor="reply-note">Send a little reply</label><textarea id="reply-note" value={reply} onChange={event => setReply(event.target.value)} placeholder={opened.category === 'help' ? 'I’d love to help…' : 'Leave a kind thought…'} rows={2} required maxLength={180} /><div className="reply-row"><input aria-label="Your name" placeholder="Your name (optional)" value={author} onChange={event => setAuthor(event.target.value)} /><button className="button button-green" type="submit">Send <Send size={14} /></button></div></form></Modal>}
    {toast && <div className="toast-message" role="status">{toast}<Check size={15} /></div>}
  </div>
}

function Impact() {
  const [joined, setJoined] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const [storyImageFailed, setStoryImageFailed] = useState(false)
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof fetchImpactSummary>> | null>(null)
  const [summaryError, setSummaryError] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!impactApiEnabled) return
    fetchImpactSummary().then(setSummary).catch(issue => setSummaryError(issue instanceof Error ? issue.message : 'Could not load live impact totals.'))
  }, [])
  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('')
    const email = String(new FormData(event.currentTarget).get('email'))
    if (subscriptionsApiEnabled) {
      try { setMessage(await subscribeToUpdates(email)); setJoined(true) }
      catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not add you to the update list.') }
    } else setError('The shared email signup API is not connected yet. Your email was not saved.')
  }
  return <div className="subpage wrap"><section className="subpage-hero impact-hero"><div><p className="eyebrow"><Sparkles size={14} /> LITTLE THINGS, TOGETHER</p><h1>Look what<br />we can <em>do.</em></h1><p className="intro">Every meal shared, every note opened, every time someone shows up. This is what a community looks like.</p><a className="button button-green" href="#community-story">See how it adds up <ArrowDown size={15} /></a></div>
    <figure className="relative m-0 aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#dceaf0] shadow-[0_12px_32px_#7296a229]">
      {imageFailed
        ? <div className="absolute inset-0 grid content-center justify-items-center gap-3 p-6 text-center text-sm text-[#254351]"><HandHeart size={32} aria-hidden="true" /> Neighbours sharing food at a community pantry</div>
        : <img src={`${import.meta.env.BASE_URL}impact-community.webp`} onError={() => setImageFailed(true)} alt="Neighbours sharing fresh vegetables across a community pantry table" width={762} height={506} className="absolute inset-0 h-full w-full object-cover" />}
    </figure>
  </section>
    <section className="impact-stats live-impact-stats"><div><b>{summary?.availableOfferings ?? '—'}</b><small>Food offerings available now</small></div><div><b>{summary?.activeClaims ?? '—'}</b><small>Pickups currently reserved</small></div><div><b>{summary?.completedRescues ?? '—'}</b><small>Pickups marked complete</small></div></section>{summaryError && <p className="api-notice" role="status">Live totals unavailable: {summaryError}</p>}{!summary && !summaryError && <p className="api-notice" role="status">{impactApiEnabled ? 'Loading live totals from AWS…' : 'Live impact totals are not connected to AWS yet.'}</p>}<p className="impact-count-note">These are real donation records from the shared AWS database. Each count represents an offering or pickup, not an estimated number of meals or people reached.</p>
    <section className="impact-story" id="community-story"><figure className="relative m-0 aspect-[4/3] overflow-hidden rounded-2xl bg-[#e9efe3] shadow-[0_12px_32px_#23463824]">{storyImageFailed
      ? <div className="absolute inset-0 grid content-center justify-items-center gap-3 p-6 text-center text-sm text-[#254d3d]"><HandHeart size={32} aria-hidden="true" /> Preparing food to share with neighbours</div>
      : <img src={`${import.meta.env.BASE_URL}impact-sharing-table.webp`} alt="A volunteer sets a bag of bread and oranges on a Christmas sharing table" loading="lazy" onError={() => setStoryImageFailed(true)} className="absolute inset-0 h-full w-full object-cover object-center" />}</figure><div><p className="eyebrow">IT STARTS CLOSE TO HOME</p><h2>Warmth is something<br />we <em>make together.</em></h2><p>Alora brings neighbours, local food partners, and caring community members together. A shared meal can ease a hard week. A thoughtful note can remind someone they’re seen. Small gestures become a culture of care.</p><p>We’re still growing, and every neighbour who joins makes the circle a little wider.</p><Link className="button button-green" to="/foodshare">Be part of it <ArrowUpRight size={15} /></Link></div></section>
    <section className="join-card"><div><p className="eyebrow">THERE’S A PLACE FOR YOU HERE</p><h2>{joined ? 'You’re on the list.' : 'Come be a good neighbour.'}</h2><p>{joined ? (weeklyEmailsEnabled ? 'You’re opted in to weekly emails with real Alora impact totals. Every message includes an unsubscribe link.' : 'Your opt-in is saved in AWS. Weekly emails will begin after Alora finishes email sender setup.') : 'Opt in to weekly emails with live food rescue totals. Your email is stored in AWS only after you consent, and every message includes an unsubscribe link.'}</p>{message && <p className="api-notice" role="status">{message}</p>}{error && <p className="api-notice" role="alert">{error}</p>}</div>{joined ? <span className="joined-check"><Check size={24} /></span> : subscriptionsApiEnabled ? <form onSubmit={join}><label className="visually-hidden" htmlFor="join-email">Your email address</label><input id="join-email" name="email" type="email" required placeholder="Your email address"/><label className="subscription-consent"><input type="checkbox" required/><span>I agree to receive weekly impact emails. I can unsubscribe at any time.</span></label><button className="button button-green" type="submit">Count me in <ArrowUpRight size={15} /></button></form> : <p className="api-notice">Email signup isn’t connected; no email has been saved.</p>}</section>
  </div>
}

function NotFound() { return <section className="not-found wrap"><Snowflake size={28} /><p className="eyebrow">A LITTLE DETOUR</p><h1>This path is<br /><em>under snow.</em></h1><Link className="button button-green" to="/">Back to the warm place <ArrowRight size={15} /></Link></section> }

function AppShell() {
  const { pathname } = useLocation()
  return <div className={pathname === '/' ? 'site-shell home-shell' : 'site-shell'}>{!/^\/foodshare\/*$/i.test(pathname) && <div className="snow-overlay" aria-hidden="true"/>}<Header /><main><Routes><Route path="/" element={<Home />} /><Route path="/foodshare" element={<FoodShare />} /><Route path="/winter-wedding-rescue" element={<WinterWeddingRescue />} /><Route path="/postoffice" element={<PostOffice />} /><Route path="/board" element={<PostOffice community />} /><Route path="/impact" element={<Impact />} /><Route path="/oauth/callback" element={<OAuthCallback />} /><Route path="/unsubscribe" element={<Unsubscribe />} /><Route path="*" element={<NotFound />} /></Routes></main><Footer /></div>
}

export default function App() { return <AuthProvider><AppShell /></AuthProvider> }
