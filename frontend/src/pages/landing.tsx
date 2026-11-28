import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { animate, motion, MotionConfig, useInView, useMotionValue, useMotionValueEvent, useScroll, useSpring, useTransform } from 'motion/react'
import '@fontsource-variable/geist-mono'
import { api } from '../api'
import { GoogleMark } from './common'
import { Exchange } from './landing-credits'
import { EASE, Faq, Magnetic, Marquee, ReadingProgress, useTimeline, Words } from './landing-motion'
import './landing.css'

// Real numbers from the ESS Silver tables (question "netusoft", missing codes left out).
const NETUSOFT = [
  { label: 'Every day', n: 35393 },
  { label: 'Most days', n: 3982 },
  { label: 'A few times a week', n: 2143 },
  { label: 'Only occasionally', n: 2322 },
  { label: 'Never', n: 6226 },
]
const TOTAL = NETUSOFT.reduce((s, b) => s + b.n, 0)
const pct = (n: number) => Math.round((n / TOTAL) * 100)

const Bars = () => (
  <div className="lp-bars">
    {NETUSOFT.map((b, i) => (
      <div key={b.label} className={i === 0 ? 'top' : ''}><span>{b.label}</span><div><i style={{ width: `${pct(b.n)}%` }} /></div><b>{pct(b.n)}%</b></div>
    ))}
  </div>
)
const SearchIcon = () => <svg className="lp-ic" viewBox="0 0 20 20" aria-hidden><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" /></svg>

// Real questions (Silver tables) for the faint cards around the hero: three left, three right.
const DRIFT: [string, string][] = [
  ['Do you find your work stressful?', 'GSS · 2022'],
  ['How often do you meet friends socially?', 'ESS · 2023'],
  ['How happy are you these days?', 'GSS · 2024'],
  ['Can most people be trusted?', 'GSS · 2022'],
  ['How often do you use the internet?', 'ESS · 2023'],
  ['How is your health in general?', 'ESS · 2023'],
]

// Real questions picked from the Silver tables, word for word, for the moving wall.
const WALL: [string, string, number][] = [
  ['How satisfied are you with how your life has turned out so far?', 'European Social Survey', 2006],
  ['How often do you not have time to complete all your work tasks?', 'Sikt', 2021],
  ['Do you want to become a manager yourself in the future?', 'Stack Overflow', 2019],
  ['Including yourself, how many people currently live in your household?', 'Twin-2K-500', 2025],
  ['Do you feel in any way discriminated against on your job because of your age?', 'General Social Survey', 2002],
  ['Overall, how confident are you that you could use less energy than you do now?', 'European Social Survey', 2016],
  ['How would you rate the current level of trust among group members overall?', 'Sikt', 2019],
  ['Are you the "IT support person" for your family?', 'Stack Overflow', 2019],
  ['Which of the following best describes your spending habits?', 'Twin-2K-500', 2025],
  ['In your opinion, what is the ideal age for a woman/man to retire permanently?', 'European Social Survey', 2018],
  ['How large is the team that you work on?', 'Stack Overflow', 2013],
  ['Aside from weddings and funerals, how often do you attend religious services?', 'Twin-2K-500', 2025],
  ['Were you born in the municipality you live in now and did you grow up there?', 'Sikt', 2019],
  ['What is the proportion of women at your workplace?', 'European Social Survey', 2004],
  ['How do you feel about the length of the survey that you just completed?', 'Stack Overflow', 2018],
  ['How many African countries do you think are in the United Nations?', 'Twin-2K-500', 2025],
  ['In your opinion, what is the ideal age for a boy or man to become a father?', 'European Social Survey', 2006],
  ['Do you find your work stressful?', 'General Social Survey', 2022],
]
// from → to for the count-up; the year counts down from today, the rest count up from zero
const numbers = (questions: number, sources: number): [number, number, string][] =>
  [[0, questions, 'questions, word for word'], [0, sources, 'survey programmes'], [0, 30, 'countries'], [2025, 1972, 'earliest survey year']]

// Hero parts arrive one after another; i is the order.
const rise = (i: number) => ({
  initial: { opacity: 0, y: 24, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.9, delay: 0.1 + i * 0.12, ease: EASE },
})
// Everything below the hero fades up once, when it scrolls into view.
const reveal = (i = 0) => ({
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-80px' },
  transition: { duration: 0.75, delay: i * 0.08, ease: EASE },
})

const fmt = (n: number) => (n >= 10000 ? n.toLocaleString('en') : String(n)) // 60,960 but 1972, a year

function Count({ from, to }: { from: number; to: number }) {
  const ref = useRef<HTMLElement>(null)
  const seen = useInView(ref, { once: true, margin: '-60px' })
  useEffect(() => {
    if (!seen) return
    const run = animate(from, to, { duration: 1.6, ease: EASE, onUpdate: v => { if (ref.current) ref.current.textContent = fmt(Math.round(v)) } })
    return () => run.stop()
  }, [seen, from, to])
  return <b ref={ref}>{fmt(to)}</b>
}

// The four steps mirror the app's own pages, so each one links to where you do it.
const STEPS = [
  { title: 'Search questions', text: 'Type a topic. Questions asked with the same wording are grouped, so you see what has been used before.', to: '/search', cta: 'Search now' },
  { title: 'Check how people answered', text: 'Each question shows its exact wording, its options and the real answers, overall, by year and by country.', to: '/search', cta: 'Browse questions' },
  { title: 'Build your survey', text: 'Add the questions you trust, reorder them and send the survey to Google Forms. Your form stays on Google.', to: '/forms', cta: 'Start a survey' },
  { title: 'Collect real answers', text: 'Share the Google Form. Answers come back with a quality check, so you know which ones to trust.', to: '/forms', cta: 'See your surveys' },
] as const

const FAQ = [
  ['Is it free?', 'Yes. You start with 20 credits. You earn more by answering forms, confirming similar questions or sharing survey data.'],
  ['Where do the questions come from?', 'From large public surveys (European Social Survey, General Social Survey, Sikt, Stack Overflow, Twin-2K-500) and from surveys students share.'],
  ['Do I have to leave Google Forms?', 'No. You build the survey here and it is sent to Google Forms. Respondents answer on Google, as usual.'],
  ['Can I share my own survey data?', 'Yes. Upload a CSV and its codebook. You confirm what each column means and earn credits when it is published.'],
]

export function LandingPage() {
  const [scrolled, setScrolled] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [menu, setMenu] = useState(false)
  const [wallPaused, setWallPaused] = useState(false)
  const home = useQuery({ queryKey: ['home'], queryFn: () => api.home() })
  const [step, setStep] = useState(0)
  const stepRefs = useRef<(HTMLElement | null)[]>([])
  // The drifting cards lean away from the mouse a little, for depth.
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const driftX = useSpring(useTransform(mx, v => v * -18), { stiffness: 60, damping: 20 })
  const driftY = useSpring(useTransform(my, v => v * -12), { stiffness: 60, damping: 20 })
  const onHeroMove = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    mx.set((e.clientX - r.left) / r.width - 0.5)
    my.set((e.clientY - r.top) / r.height - 0.5)
  }

  // The header steps aside while reading down, and comes back as soon as the visitor scrolls up.
  const { scrollY } = useScroll()
  useMotionValueEvent(scrollY, 'change', v => {
    setScrolled(v > 24)
    setHidden(v > 480 && v > (scrollY.getPrevious() ?? 0))
  })
  // Leaving the hero: the text eases back, the side cards slide away faster (depth).
  const heroRef = useRef<HTMLElement>(null)
  const { scrollYProgress: leave } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const contentY = useTransform(leave, [0, 1], [0, -90])
  const contentFade = useTransform(leave, [0, 0.75], [1, 0])
  const driftLift = useTransform(leave, [0, 1], [0, -220])
  const { ref: stepsRef, fill: stepsFill } = useTimeline()

  // The step crossing the middle of the viewport drives the preview on the right.
  useEffect(() => {
    const io = new IntersectionObserver(
      entries => entries.forEach(e => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.step))),
      { rootMargin: '-48% 0px -48% 0px' }, // a thin band at the middle, where the screen is pinned
    )
    stepRefs.current.forEach(el => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <MotionConfig reducedMotion="user">
    <div className="lp">
      <a href="#main" className="lp-skip">Skip to content</a>
      <ReadingProgress />
      <motion.header className={`lp-header${scrolled ? ' scrolled' : ''}`} animate={{ y: hidden ? '-120%' : 0 }} transition={{ duration: 0.35, ease: EASE }}
        onFocus={() => setHidden(false)} onKeyDown={e => { if (e.key === 'Escape') setMenu(false) }}>
        <div className="lp-bar-inner">
          <Link to="/" className="lp-logo"><span className="lp-mark" aria-hidden />openform</Link>
          <nav className="lp-links" aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#credits">Credits</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="lp-actions">
            <Link to="/search" search={{ q: '' }} className="lp-search-link" aria-label="Search questions"><SearchIcon /></Link>
            <button className="lp-signin" onClick={() => api.signIn('/')}>Sign in</button>
            <Link to="/search" search={{ q: '' }} className="lp-pill">Explore <span aria-hidden>→</span></Link>
            <button className="lp-menu-btn" aria-label="Menu" aria-expanded={menu} aria-controls="lp-menu" onClick={() => setMenu(m => !m)}>
              <svg viewBox="0 0 20 20" aria-hidden><path d={menu ? 'M5 5l10 10M15 5L5 15' : 'M3 6h14M3 10h14M3 14h14'} /></svg>
            </button>
          </div>
          {menu && (
            <nav id="lp-menu" className="lp-menu" aria-label="Menu" onClick={() => setMenu(false)}>
              <a href="#how">How it works</a>
              <a href="#credits">Credits</a>
              <a href="#faq">FAQ</a>
              <Link to="/search" search={{ q: '' }}>Search questions</Link>
              <button onClick={() => api.signIn('/')}>Sign in with Google</button>
            </nav>
          )}
        </div>
      </motion.header>

      <main id="main">
      <section className="lp-hero" ref={heroRef} onMouseMove={onHeroMove}>
        <div className="lp-glow" aria-hidden />
        {/* quiet background: real questions drifting at the edges, never next to the text */}
        <motion.div className="lp-drift" aria-hidden style={{ x: driftX, y: driftY, translateY: driftLift }}>
          {DRIFT.map(([text, source], i) => (
            <motion.span key={text} className={`d${i}`} initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ duration: 1.2, delay: 0.7 + i * 0.12 }}>
              {text}<small>{source}</small>
            </motion.span>
          ))}
        </motion.div>
        <motion.div className="lp-hero-content" style={{ y: contentY, opacity: contentFade }}>
        <h1>
          <span className="lp-line"><Words text="Find survey questions" /></span>
          <span className="lp-line2">
            <Words text="that already work." delay={0.24} />
            <motion.span className="lp-underline" aria-hidden initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.9, delay: 0.85, ease: EASE }} />
            <motion.span className="lp-tag" aria-hidden initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, delay: 1.25, ease: EASE }}><i />Tested wording</motion.span>
          </span>
        </h1>
        <motion.p className="lp-sub" {...rise(3)}>A shared library of real survey questions, built by students for students. See how thousands of people answered, reuse what works, and give back.</motion.p>
        <motion.div className="lp-ctas" {...rise(4)}>
          <Magnetic><Link to="/search" search={{ q: '' }} className="lp-btn">Explore questions <span aria-hidden>→</span></Link></Magnetic>
          <motion.button className="lp-btn ghost" whileTap={{ scale: 0.97 }} onClick={() => api.signIn('/')}><GoogleMark className="lp-g" />Sign in with Google</motion.button>
        </motion.div>
        </motion.div>
        <motion.a href="#library" className="lp-cue" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.4 }}>See the library<i aria-hidden /></motion.a>
      </section>

      <section id="library" className="lp-wall" aria-labelledby="wall-title">
        <motion.div className="lp-inner lp-wall-head" {...reveal()}>
          <div>
            <span className="lp-mono">From the library</span>
            <h2 id="wall-title">Questions real people <em>already answered.</em></h2>
          </div>
          <button className="lp-pause" aria-pressed={wallPaused} onClick={() => setWallPaused(v => !v)}>{wallPaused ? '▶ Play' : '❚❚ Pause'}</button>
        </motion.div>
        {[WALL.slice(0, 9), WALL.slice(9)].map((row, r) => (
          <Marquee key={r} direction={r ? -1 : 1} speed={r ? 1.3 : 1.6} paused={wallPaused}>
            {/* the row is drawn twice so the loop has no seam; the copy is hidden from screen readers */}
            {[0, 1].map(copy => (
              <ul key={copy} aria-hidden={copy === 1 || undefined}>
                {row.map(([text, source, year]) => (
                  <li key={text}><p>{text}</p><span>{source} · {year}</span></li>
                ))}
              </ul>
            ))}
          </Marquee>
        ))}
      </section>

      <section className="lp-numbers lp-inner" aria-label="The library in numbers">
        {home.data && numbers(home.data.questions, home.data.sources).map(([from, to, label], i) => (
          <motion.div key={label} {...reveal(i)}><Count from={from} to={to} /><span>{label}</span></motion.div>
        ))}
      </section>

      <section id="how" className="lp-how">
        <div className="lp-inner">
          <motion.div {...reveal()}>
            <span className="lp-mono">How it works</span>
            <h2>From a topic to <em>real answers</em>, in four steps.</h2>
          </motion.div>
          <div className="lp-how-grid">
            <ol className="lp-steps" ref={stepsRef}>
              <span className="lp-rail" aria-hidden><motion.i style={{ scaleY: stepsFill }} /></span>
              {STEPS.map((s, i) => (
                <li key={s.title} ref={el => { stepRefs.current[i] = el }} data-step={i} className={i === step ? 'on' : ''}>
                  <span className="lp-num">
                    {i === step && <motion.span className="lp-num-bg" layoutId="lp-step-dot" transition={{ type: 'spring', stiffness: 300, damping: 30 }} />}
                    {i + 1}
                  </span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                    <Link to={s.to} className="lp-try">{s.cta} →</Link>
                    <div className="lp-inline" aria-hidden>{SCREENS[i]}</div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="lp-screen" aria-hidden>
              <div className="lp-app-top small"><span className="lp-dots"><i /><i /><i /></span><span className="lp-mono">openform</span></div>
              {/* no exit wait: the new screen replaces the old one at once and settles in */}
              <motion.div className="lp-screen-body" key={step} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }}>
                {SCREENS[step]}
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      <section id="credits" className="lp-credits">
        <Exchange />
      </section>

      <section id="faq" className="lp-faq">
        <motion.div className="lp-faq-head" {...reveal()}>
          <span className="lp-mono">Questions</span>
          <h2>Good to know.</h2>
        </motion.div>
        <motion.div className="lp-faq-list" {...reveal(1)}>
          {FAQ.map(([qq, a]) => <Faq key={qq} q={qq} a={a} />)}
        </motion.div>
      </section>

      </main>

      <div className="lp-end">
      <motion.section className="lp-final" initial={{ opacity: 0, scale: 0.97 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.8, ease: EASE }}>
        <span className="lp-start"><i />You start with 20 credits</span>
        <h2>Start your survey from<br /><em>questions that worked.</em></h2>
        <div className="lp-ctas">
          <Magnetic><Link to="/search" search={{ q: '' }} className="lp-btn light">Explore questions <span aria-hidden>→</span></Link></Magnetic>
          <button className="lp-btn ghost dark" onClick={() => api.signIn('/')}>Sign in with Google</button>
        </div>
      </motion.section>

      <footer className="lp-foot">
        <div className="lp-foot-top">
          <div className="lp-foot-brand">
            <span className="lp-logo"><span className="lp-mark" aria-hidden />openform</span>
            <p>A library of surveys, at the question level.</p>
          </div>
          <nav aria-label="Product">
            <span className="lp-mono">Product</span>
            <Link to="/search" search={{ q: '' }}>Search questions</Link>
            <Link to="/forms">Build a survey</Link>
            <Link to="/upload">Share data</Link>
            <Link to="/earn">Earn credits</Link>
          </nav>
          <nav aria-label="Learn">
            <span className="lp-mono">Learn</span>
            <a href="#how">How it works</a>
            <a href="#credits">Credits</a>
            <a href="#faq">FAQ</a>
          </nav>
        </div>
        <div className="lp-foot-bottom">
          <span>© 2026 OpenForm</span>
          <span>Master's project in Big Data &amp; AI</span>
        </div>
      </footer>
      </div>
    </div>
    </MotionConfig>
  )
}

// One preview per step of "How it works" (illustrative, except the ESS bars).
const SCREENS = [
  <>
    <div className="s-search"><SearchIcon />stress at work<span className="s-caret" /></div>
    {[
      ['Do you find your work stressful?', 'General Social Survey', '11 surveys'],
      ['How much of the time do you find your job stressful?', 'European Social Survey', '1 survey'],
      ['Is relaxed, handles stress well', 'Sikt · Twin-2K-500', '15 surveys'],
    ].map(([t, s, n]) => (
      <div key={t} className="s-row"><div><b>{t}</b><span>{s}</span></div><em>{n}</em></div>
    ))}
  </>,
  <>
    <span className="lp-mono">European Social Survey · round 11</span>
    <h4 className="s-q">How often do you use the internet on these or any other devices?</h4>
    <Bars />
    <div className="lp-tabs"><span className="on">All</span><span>By year</span><span>By country</span></div>
  </>,
  <>
    <div className="s-head"><b>Thesis: digital wellbeing</b><span>4 questions</span></div>
    {['How often do you use the internet?', 'How much of the time do you find your job stressful?', 'How satisfied are you with life as a whole?', 'How often do you feel lonely?'].map((t, i) => (
      <div key={t} className="s-item"><em>{i + 1}</em>{t}</div>
    ))}
    <div className="s-send">Send to Google Forms</div>
  </>,
  <>
    <div className="s-head"><b>Responses</b><span>38 so far</span></div>
    {([['Response 38 · 2 min ago', 'Careful'], ['Response 37 · 9 min ago', 'Careful'], ['Response 36 · 12 min ago', 'Rushed'], ['Response 35 · 20 min ago', 'Careful']] as const).map(([t, q]) => (
      <div key={t} className="s-resp"><b>{t}</b><em className={q === 'Rushed' ? 'out' : ''}>{q}</em></div>
    ))}
  </>,
]
