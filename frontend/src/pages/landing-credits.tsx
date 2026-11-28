import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react'

// "Give a little, get more", told with the product itself. The section is pinned; scrolling down moves a
// horizontal track of three panels (motion.dev's scroll gallery pattern), and inside each panel the scroll
// also drives small product moments: a form gets answered, questions join the library, a dataset unlocks.
// Everything is scroll-linked, so scrolling back plays it in reverse, and a fast scroll still shows the gist.

// Where each panel is in focus, as fractions of the pinned section; between them the track slides.
const GIVE: [number, number] = [0.02, 0.24]
const GROW: [number, number] = [0.38, 0.6]
const GET: [number, number] = [0.74, 0.98]

const useLocal = (p: MotionValue<number>, [a, b]: [number, number]) => useTransform(p, [a, b], [0, 1])
// a 0 → 1 ramp inside a panel's own progress
const useStep = (t: MotionValue<number>, a: number, b: number) => useTransform(t, [a, b], [0, 1])

function useRounded(v: MotionValue<number>, start: number) {
  const [n, setN] = useState(start)
  useMotionValueEvent(v, 'change', x => setN(Math.round(x)))
  return n
}

function Toast({ t, from, children, tone = 'give', at }: { t: MotionValue<number>; from: number; children: ReactNode; tone?: 'give' | 'get'; at: 'top' | 'bottom' }) {
  const s = useStep(t, from, from + 0.12)
  const y = useTransform(s, [0, 1], [18, 0])
  return <motion.div className={`xs-toast ${tone} ${at}`} style={{ opacity: s, y }}>{children}</motion.div>
}

function GivePanel({ t }: { t: MotionValue<number> }) {
  const pick = useStep(t, 0.18, 0.32)
  const same = useStep(t, 0.66, 0.78)
  const yesBg = useTransform(same, [0, 1], ['#ffffff', '#4a7566'])
  const yesInk = useTransform(same, [0, 1], ['#2b302e', '#ffffff'])
  return (
    <div className="xs-vignette give">
      <div className="xs-ui xs-form">
        <div className="xs-ui-head"><b>Sleep &amp; study habits</b><span>by Lina · MSc Psychology</span></div>
        <p className="xs-q">How many hours do you sleep on exam nights?</p>
        {['Less than 5', '5 to 6', '7 to 8', 'More than 8'].map((o, i) => (
          <div key={o} className="xs-opt">
            {i === 1 && <motion.span className="xs-opt-bg" style={{ opacity: pick }} />}
            <span className="xs-radio">{i === 1 && <motion.i style={{ scale: pick }} />}</span>{o}
          </div>
        ))}
      </div>
      <Toast t={t} from={0.36} at="top"><em>+3</em>Thanks for helping Lina</Toast>
      <div className="xs-ui xs-pair">
        <span className="lp-mono">Same question?</span>
        <div className="xs-pair-qs"><p>How often do you feel stressed at work?</p><p>Do you find your work stressful?</p></div>
        <div className="xs-pair-btns">
          <motion.span style={{ backgroundColor: yesBg, color: yesInk }}>Yes, same</motion.span>
          <span>Different</span>
        </div>
      </div>
      <Toast t={t} from={0.8} at="bottom"><em>+1</em>Pair confirmed</Toast>
    </div>
  )
}

const SHELF = ['Do you find your work stressful?', 'How happy are you these days?', 'Can most people be trusted?', 'How is your health in general?', 'How often do you use the internet?', 'How often do you meet friends?']
const MINE = ['Hours of sleep on exam nights', 'Cups of coffee per exam day', 'How stressed before an exam?', 'Study hours per week', 'Do you study with friends?', 'Sleep quality last week']

function MineCard({ t, i, q }: { t: MotionValue<number>; i: number; q: string }) {
  const s = useStep(t, 0.08 + i * 0.07, 0.24 + i * 0.07)
  const x = useTransform(s, [0, 1], [-60, 0])
  const y = useTransform(s, [0, 1], [-30, 0])
  const rotate = useTransform(s, [0, 1], [-6, 0])
  return <motion.div className="xs-card mine" style={{ opacity: s, x, y, rotate }}>{q}</motion.div>
}

function GrowPanel({ t }: { t: MotionValue<number> }) {
  const base = useQuery({ queryKey: ['home'], queryFn: () => api.home() }).data?.questions ?? 0
  const count = base + useRounded(useTransform(t, [0.55, 0.75], [0, 18]), 0) // the 18 questions of the upload join
  return (
    <div className="xs-vignette grow">
      <div className="xs-ui xs-upload">
        <span className="xs-file">CSV</span>
        <div><b>Exam stress 2026</b><span>212 rows · 18 questions · your thesis</span></div>
      </div>
      <div className="xs-shelf">
        {SHELF.map(q => <div key={q} className="xs-card">{q}</div>)}
        {MINE.map((q, i) => <MineCard key={q} t={t} i={i} q={q} />)}
      </div>
      <div className="xs-counter"><b>{count.toLocaleString('en')}</b><span>questions in the library</span></div>
      <Toast t={t} from={0.8} at="bottom"><em>+15</em>Thanks for sharing your data</Toast>
    </div>
  )
}

function Face({ t, at }: { t: MotionValue<number>; at: number }) {
  const s = useStep(t, at, at + 0.06)
  return <motion.span style={{ scale: s, opacity: s }} />
}

function GetPanel({ t }: { t: MotionValue<number> }) {
  const dl = useStep(t, 0.12, 0.34)
  const done = useTransform(dl, v => (v >= 1 ? 1 : 0))
  const notDone = useTransform(done, v => 1 - v)
  const fill = useStep(t, 0.48, 0.86)
  const got = useRounded(useTransform(fill, [0, 1], [0, 20]), 0)
  return (
    <div className="xs-vignette get">
      <div className="xs-ui xs-dataset">
        <span className="lp-mono">Full dataset</span>
        <b>European Social Survey · round 11</b>
        <span className="xs-meta">50,116 people · 30 countries</span>
        <div className="xs-dl">
          <motion.i style={{ scaleX: dl }} />
          <motion.span style={{ opacity: notDone }}>Unlock · 10 credits</motion.span>
          <motion.span style={{ opacity: done }}>Downloaded ✓</motion.span>
        </div>
      </div>
      <Toast t={t} from={0.34} tone="get" at="top"><em>−10</em>Dataset unlocked</Toast>
      <div className="xs-ui xs-resp">
        <span className="lp-mono">Your survey · Exam stress &amp; sleep</span>
        <div className="xs-resp-row"><b>{got}</b><span>of 20 answers</span></div>
        <div className="xs-bar"><motion.i style={{ scaleX: fill }} /></div>
        <div className="xs-faces">{[0, 1, 2, 3, 4].map(i => <Face key={i} t={t} at={0.5 + i * 0.08} />)}</div>
      </div>
      <Toast t={t} from={0.86} tone="get" at="bottom"><em>−5</em>20 careful answers received</Toast>
    </div>
  )
}

const PANELS = [
  { n: '01', key: 'Give', title: 'Help a classmate.', text: 'Answer their survey with care, or tell us when two questions mean the same. Careful help earns credits.' },
  { n: '02', key: 'Grow', title: 'Share what you collected.', text: 'Upload the data from your own survey. Its questions join the library, searchable by everyone, and you earn credits.' },
  { n: '03', key: 'Get', title: 'Get what your research needs.', text: 'Spend credits on full datasets, or on real people answering your survey.' },
]

export function Exchange() {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const p = useSpring(scrollYProgress, { stiffness: 260, damping: 42, restDelta: 0.0005 })

  // the track holds on each panel while its moments play, and slides in between
  const x = useTransform(p, [0, GIVE[1], GROW[0], GROW[1], GET[0], 1], ['0%', '0%', '-33.333%', '-33.333%', '-66.667%', '-66.667%'])
  const give = useLocal(p, GIVE)
  const grow = useLocal(p, GROW)
  const get = useLocal(p, GET)
  const locals = [give, grow, get]
  // the wallet moves exactly when each toast appears in its panel
  const credits = useRounded(useTransform(p,
    [0, 0.1, 0.13, 0.2, 0.22, 0.55, 0.58, 0.82, 0.85, 0.94, 0.97],
    [20, 20, 23, 23, 24, 24, 39, 39, 29, 29, 24]), 20)
  const [beat, setBeat] = useState(0)
  useMotionValueEvent(p, 'change', v => setBeat(v < 0.31 ? 0 : v < 0.67 ? 1 : 2))

  return (
    <div className="xs" ref={ref}>
      <div className="xs-pin">
        <div className="xs-top">
          <div>
            <span className="lp-mono">How the library stays alive</span>
            <h2>Everyone gives a little. <em>Everyone gets more.</em></h2>
          </div>
          <div className="xs-status">
            <div className="xs-wallet"><span className="lp-mono">Your credits</span><b>{credits}</b></div>
            <ol className="xs-steps">
              {PANELS.map((s, i) => (
                <li key={s.key} className={i === beat ? 'on' : ''}>
                  <span className="xs-seg"><motion.i style={{ scaleX: locals[i] }} /></span>{s.n} {s.key}
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="xs-viewport">
          <motion.div className="xs-track" style={{ x }}>
            {PANELS.map((s, i) => (
              <section key={s.key} className={`xs-panel p${i}`} aria-label={`${s.n} ${s.key}`}>
                <div className="xs-copy">
                  <span className="xs-n">{s.n}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
                {i === 0 && <GivePanel t={give} />}
                {i === 1 && <GrowPanel t={grow} />}
                {i === 2 && <GetPanel t={get} />}
              </section>
            ))}
          </motion.div>
        </div>
        <p className="xs-note">No card, no subscription. Everyone starts with 20 credits.</p>
      </div>
    </div>
  )
}
