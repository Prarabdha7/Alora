import { useEffect, useRef, useState } from 'react'
import './noel-post.css'

const stories = [
  {
    id: 'gifts', category: 'THE GIFT GUIDE', title: 'Give a Little Joy',
    description: 'Thoughtful little things for the people who make your season bright.',
    action: 'Find gift ideas', alt: 'Gold ribbons on red presents nestled in evergreen branches',
    ideas: [
      ['For the homebody', 'Pair a favorite paperback with cozy socks and a handwritten note.'],
      ['For the sweet tooth', 'Layer cocoa, chocolate chips, and mini marshmallows in a jar and tie it with ribbon.'],
      ['For someone far away', 'Print a favorite photo and mail it with a letter about the day you took it.'],
    ],
  },
  {
    id: 'cocoa', category: 'THE CHRISTMAS KITCHEN', title: 'Something Sweet',
    description: 'Warm mugs, spiced bakes, and recipes worth making every December.',
    action: 'Make holiday cocoa', alt: 'A steaming red mug of hot chocolate with marshmallows and star cookies',
    ideas: [
      ['Gather your ingredients', 'For two mugs: 2 cups milk, 2 tbsp unsweetened cocoa, 2 tbsp sugar, a pinch of salt, and ¼ tsp vanilla.'],
      ['Whisk and warm', 'Whisk the cocoa, sugar, and salt into a splash of milk in a saucepan. Add the rest of the milk and heat gently, stirring, until steaming.'],
      ['Make it festive', 'Take the pan off the heat and stir in the vanilla. Pour into mugs and top with marshmallows or a candy cane.'],
    ],
  },
  {
    id: 'wreath', category: 'THE FESTIVE HOME', title: 'Deck the Halls',
    description: 'Simple touches and timeless traditions to make home feel like Christmas.',
    action: 'Explore decorating ideas', alt: 'An evergreen wreath with a red velvet bow on a dark wooden door',
    ideas: [
      ['Dress the door', 'Give a simple evergreen wreath a velvet ribbon and tuck in a few pinecones.'],
      ['Bring the outdoors in', 'Fill a shallow bowl with pinecones and dried orange slices for an easy centerpiece.'],
      ['Start a new tradition', 'Pick one ornament each year that reminds you of something you did together.'],
    ],
  },
]

type IconName = 'snow' | 'tree' | 'arrow' | 'down' | 'menu' | 'close'

function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, string> = {
    snow: 'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.6l4.1-1.1-1.1-4.1M17.4 18.6l-1.1-4.1 4.1-1.1M3.6 13.4l4.1 1.1-1.1 4.1M17.4 5.4l-1.1 4.1 4.1 1.1',
    tree: 'M12 2 7 8h2l-5 6h3l-4 5h18l-4-5h3l-5-6h2L12 2Zm0 17v3',
    arrow: 'M3 12h17m-6-6 6 6-6 6',
    down: 'm5 9 7 7 7-7',
    menu: 'M3 6h18M3 12h18M3 18h18',
    close: 'm6 6 12 12M18 6 6 18',
  }
  return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

function Sprig({ flip = false }: { flip?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 120 60" className={`hidden w-28 shrink-0 text-[#d9ab70] opacity-65 lg:block ${flip ? '-scale-x-100' : ''}`} fill="none" stroke="currentColor" strokeWidth="1">
    <path d="M3 51c37 5 74-8 113-40M23 51C19 37 15 26 6 20m37 29C47 34 45 19 39 9m23 33c16 2 31 0 41-5M80 33c3-10 4-19 2-29" />
    <path d="m17 41-11-8m13 12 4-11m10 16-6-13m17 8-11-15m12 10 9-12m-9 5-10-13m9 7 7-11m8 27 8-12m-1 10 15 7m-7-11 5-12m8 6 15-1m-13-1 3-13m5 7 13-3m-8 0 2-9m-20 9-7-10m8 6 5-9m-1 31 11 5m-5-6 5-6" />
    <circle cx="39" cy="7" r="2" /><circle cx="5" cy="18" r="2" /><circle cx="105" cy="36" r="2" />
  </svg>
}

function Brand() {
  return <a href="#home" className="inline-flex min-h-11 items-center gap-3 text-[#fbf0dd]" aria-label="The Noel Post home">
    <span className="grid size-9 place-items-center rounded-full border border-[#d7aa68] text-[#e9bc7d]"><Icon name="tree" className="size-5" /></span>
    <span className="font-display text-[25px] leading-none font-semibold whitespace-nowrap">The Noel Post</span>
  </a>
}

function Art({ id, alt, hero = false }: { id: string; alt: string; hero?: boolean }) {
  const [failed, setFailed] = useState(false)
  const layout = hero ? 'absolute inset-0 h-full w-full object-cover object-[64%_58%] md:object-[center_58%]' : 'aspect-[1.72] w-full object-cover object-center'
  return failed
    ? <div role="img" aria-label={alt} className={`${layout} grid place-items-center bg-[#253a32] text-[#e1b77e]`}><Icon name={hero ? 'tree' : 'snow'} className="size-20" /></div>
    : <img className={layout} src={`${import.meta.env.BASE_URL}noel-post-media/${id}.webp`} alt={alt} onError={() => setFailed(true)} />
}

function Countdown() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const year = now.getFullYear()
  const isChristmas = now.getMonth() === 11 && now.getDate() === 25
  const next = new Date(year + Number(now.getMonth() === 11 && now.getDate() > 25), 11, 25)
  const seconds = Math.max(0, Math.ceil((next.getTime() - now.getTime()) / 1000))
  const units = [
    ['Days', Math.floor(seconds / 86400)], ['Hours', Math.floor(seconds / 3600) % 24],
    ['Minutes', Math.floor(seconds / 60) % 60], ['Seconds', seconds % 60],
  ] as const
  return <section id="countdown" aria-labelledby="countdown-title" className="scroll-mt-4 border-y border-[#d8ae77]/55 bg-[#782c37] text-[#fff2db]">
    <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-6 px-6 py-5 sm:px-10">
      <Sprig />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center md:flex-row md:gap-12 md:text-left lg:gap-16">
        <div>
          <p className="text-xs font-bold tracking-[.23em] text-[#f4cc98] uppercase">The most wonderful time</p>
          <h2 id="countdown-title" className="mt-1 font-display text-[30px] leading-tight font-semibold">{isChristmas ? 'Merry Christmas!' : 'Countdown to Christmas'}</h2>
        </div>
        {!isChristmas && <div role="timer" aria-label="Time until Christmas" className="grid w-full max-w-[410px] grid-cols-4">
          {units.map(([label, value], i) => <div key={label} className={`px-2 text-center sm:px-4 ${i ? 'border-l border-[#f4cc98]/40' : ''}`}>
            <div className="font-display text-[38px] leading-none font-semibold tabular-nums sm:text-[45px]">{String(value).padStart(2, '0')}</div>
            <div className="mt-2 text-xs font-bold tracking-[.13em] text-[#f4cc98] uppercase">{label}</div>
          </div>)}
        </div>}
      </div>
      <Sprig flip />
    </div>
  </section>
}

export default function App() {
  const [snow, setSnow] = useState(false)
  const [menu, setMenu] = useState(false)
  const [story, setStory] = useState<(typeof stories)[number] | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (story && element && !element.open) element.showModal()
  }, [story])

  const links = [['Home', '#home'], ['Countdown', '#countdown'], ['Holiday Guide', '#guide']]
  return (
    <div id="home" className="noel-post-view min-h-screen bg-[#f8efe0] text-[#20382e]">
      <header className="relative z-20 border-b border-[#e0b679]/30 bg-[#112b24] text-[#fbf0dd]">
        <div className="mx-auto flex min-h-[72px] max-w-[1280px] items-center justify-between gap-3 px-5 sm:px-10">
          <Brand />
          <nav aria-label="Main navigation" className="hidden items-center gap-9 md:flex">
            {links.map(([label, href], i) => <a key={href} href={href} className={`inline-flex min-h-11 items-center border-b border-transparent px-1 text-sm font-semibold transition hover:text-[#f2c98f] ${i === 0 ? 'text-[#f2c98f]' : ''}`}>{label}</a>)}
          </nav>
          <div className="flex items-center gap-1">
            <button type="button" aria-pressed={snow} aria-label="Let it snow" onClick={() => setSnow(!snow)} className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-sm border border-[#e0b679]/60 px-2 text-sm font-semibold transition sm:px-4 ${snow ? 'bg-[#efcd97] text-[#172d25]' : 'text-[#f5d39e] hover:bg-[#294338]'}`}>
              <Icon name="snow" className="size-[17px]" /><span className="hidden sm:inline">Let it snow</span>
            </button>
            <button className="grid size-11 cursor-pointer place-items-center md:hidden" type="button" aria-label={menu ? 'Close navigation' : 'Open navigation'} aria-expanded={menu} aria-controls="mobile-nav" onClick={() => setMenu(!menu)}><Icon name={menu ? 'close' : 'menu'} /></button>
          </div>
        </div>
        <nav id="mobile-nav" aria-label="Mobile navigation" hidden={!menu} className="border-t border-[#e0b679]/30 px-5 py-2 md:hidden">
          {links.map(([label, href]) => <a key={href} href={href} onClick={() => setMenu(false)} className="flex min-h-11 items-center text-sm font-semibold">{label}</a>)}
        </nav>
      </header>

      <main>
        <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-[#132821] text-[#fff2d9]">
          <Art id="winter-cabin" alt="" hero />
          <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,#101e18ef_0%,#101e18b0_50%,#101e1830_100%)] sm:bg-[linear-gradient(90deg,#101e18ba_0%,#101e1860_43%,transparent_72%)]" />
          {snow && <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
            {Array.from({ length: 42 }, (_, i) => <span key={i} className="absolute top-0 rounded-full bg-[#fff6e9] opacity-75 motion-safe:animate-[fall_linear_infinite]" style={{ left: `${(i * 137.51) % 100}%`, width: 2 + i % 4, height: 2 + i % 4, animationDuration: `${6 + i % 8}s`, animationDelay: `-${i * 1.07}s` }} />)}
          </div>}
          <div className="relative mx-auto flex min-h-[520px] max-w-[1280px] flex-col items-start justify-center px-6 py-16 sm:px-10 md:min-h-[550px]">
            <p className="flex items-center gap-3 text-xs font-bold tracking-[.28em] text-[#f0c68c] uppercase"><span aria-hidden="true" className="text-lg leading-none">✦</span> A little Christmas magic</p>
            <h1 id="hero-title" className="mt-5 font-display text-[clamp(3.65rem,7.25vw,7rem)] leading-[.85] font-semibold tracking-[-.045em]">’Tis the season<br /><em className="font-medium text-[#f1c589]">to be merry.</em></h1>
            <p className="mt-7 max-w-[385px] text-base leading-relaxed text-[#fff2df] sm:text-[17px]">Come in from the cold. There’s a little holiday wonder waiting for you here.</p>
            <a href="#guide" className="mt-7 inline-flex min-h-[49px] items-center gap-4 rounded-sm border border-[#edc289] bg-[#efcd97] px-5 text-sm font-bold text-[#202d23] transition hover:bg-[#ffe0ac]">Explore the holiday guide <Icon name="arrow" className="size-[17px]" /></a>
          </div>
        </section>

        <Countdown />

        <section id="guide" aria-labelledby="guide-title" className="mx-auto max-w-[1280px] scroll-mt-4 px-6 pt-12 pb-16 sm:px-10 sm:pt-14 sm:pb-20">
          <div className="text-center">
            <p className="flex items-center justify-center gap-3 text-xs font-bold tracking-[.24em] text-[#842e3b] uppercase"><span aria-hidden="true" className="text-base">✦</span> The Holiday Guide <span aria-hidden="true" className="text-base">✦</span></p>
            <h2 id="guide-title" className="mt-2 font-display text-[clamp(2.7rem,5vw,4.2rem)] leading-none font-semibold tracking-[-.033em]">Make it a merry one</h2>
            <p className="mt-3 text-base text-[#4d594c]">A few favorite ways to bring the season to life.</p>
          </div>
          <div className="mt-8 grid gap-5 sm:grid-cols-3 lg:gap-7">
            {stories.map(item => <article key={item.id} className="flex flex-col overflow-hidden rounded-md border border-[#d6c4a6] bg-[#fff8eb] shadow-[0_4px_12px_#4b36220a]">
              <Art id={item.id} alt={item.alt} />
              <div className="flex flex-1 flex-col items-start p-5 lg:p-6">
                <p className="text-xs font-bold tracking-[.15em] text-[#842e3b]">{item.category}</p>
                <h3 className="mt-2 font-display text-[34px] leading-none font-semibold">{item.title}</h3>
                <p className="mt-3 mb-3 flex-1 text-sm leading-relaxed text-[#4d594c]">{item.description}</p>
                <button type="button" onClick={() => setStory(item)} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-left text-sm font-bold text-[#842e3b] hover:underline">{item.action}<Icon name="arrow" className="size-4 shrink-0" /></button>
              </div>
            </article>)}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e0b679]/30 bg-[#112b24] text-[#fbf0dd]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-6 sm:px-10">
          <Brand />
          <a href={import.meta.env.BASE_URL} className="inline-flex min-h-11 items-center text-sm font-semibold text-[#f0d8b6] underline underline-offset-4">Back to Alora</a>
          <p className="text-sm text-[#f0d8b6]">Wishing you a warm and wonderful Christmas.</p>
        </div>
      </footer>

      <dialog ref={dialog} onClose={() => setStory(null)} aria-labelledby="story-title" className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-md border border-[#d6c4a6] bg-[#fff8eb] p-6 text-[#20382e] shadow-2xl backdrop:bg-[#101e18]/75 sm:p-8">
        {story && <>
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-bold tracking-[.15em] text-[#842e3b]">{story.category}</p>
            <form method="dialog"><button aria-label="Close holiday guide article" autoFocus className="grid size-11 cursor-pointer place-items-center rounded-full border border-[#d6c4a6] hover:bg-[#f4e8d4]"><Icon name="close" /></button></form>
          </div>
          <h2 id="story-title" className="font-display text-5xl leading-none font-semibold">{story.title}</h2>
          <ol className="mt-5 divide-y divide-[#ded0b9]">
            {story.ideas.map(([title, copy]) => <li key={title} className="py-3"><h3 className="font-display text-2xl font-bold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-[#4d594c]">{copy}</p></li>)}
          </ol>
        </>}
      </dialog>
    </div>
  )
}
