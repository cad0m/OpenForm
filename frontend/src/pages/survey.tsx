import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { AnimatePresence, motion, MotionConfig, useInView, useScroll, useSpring } from 'motion/react'
import type { Option, QuestionPage, QuestionRef } from '@contract/api'
import { api } from '../api'
import {
  AccessBlock, AddToSurvey, Back, Bars, country, isDraftOwn, isScale, LevelTag, LIMIT, Marked, mostCommon, pencil, realCounts, Response, Show,
  sourceName, type Top, TopAnswer, whole, years,
} from './common'
import { EASE } from './landing-motion'
import './survey.css'

const route = getRouteApi('/surveys/$id')
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const fade = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.5, ease: EASE } } }
const inView = { initial: { opacity: 0, y: 14 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: EASE } }
const unfold = { initial: { height: 0, opacity: 0 }, animate: { height: 'auto', opacity: 1 }, exit: { height: 0, opacity: 0 }, transition: { duration: 0.35, ease: EASE } }

// Battery questions share one long opening: print it once above its items, as the paper did.
function byStem(qs: QuestionRef[]) {
  const out: { stem: string | null; qs: QuestionRef[] }[] = []
  for (const q of qs) {
    const last = out.at(-1)
    if (q.item && q.stem && last?.stem === q.stem) last.qs.push(q)
    else out.push({ stem: q.item ? q.stem : null, qs: [q] })
  }
  return out
}

const matches = (q: QuestionRef, find: string) => !find || q.text.toLowerCase().includes(find)

// The survey page sends no answer options (contract), so each question loads its own once it scrolls near.
// shortcut: one request per question on screen; ask the api to send options with getSurvey when surveys get long.
function useQuestionNear(id: string) {
  const ref = useRef<HTMLLIElement>(null)
  const near = useInView(ref, { once: true, margin: '300px' })
  const page = useQuery({ queryKey: ['question', id], queryFn: () => api.getQuestion(id), enabled: near })
  return { ref, near, page: page.data }
}

// What every question on the paper needs from the page: the ticks, the find text, the survey's title for new drafts.
type Paper = { picked: Set<string>; toggle: (id: string) => void; term: string; title: string }

// A researcher's pencil note in the margin: how people answered.
function Note({ top }: { top: Top }) {
  if (!top) return null
  return (
    <motion.aside className="sv-note" initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease: EASE, delay: 0.2 }}>
      <b>{top.share.toFixed(0)}%</b> chose <strong>{top.label}</strong>
      <span>{top.total.toLocaleString('en')} answers</span>
    </motion.aside>
  )
}

// Unfolds under a question, on the paper: how everyone answered, and the two things to do with it.
// (a single question already has its top answer in the margin, so its sheet starts with the bars)
function AnswerSheet({ q, page, label, c, top = true }: { q: QuestionRef; page: QuestionPage; label?: string; c: Paper; top?: boolean }) {
  const d = whole(page)
  const real = d && realCounts(d, page.options)
  return (
    <motion.div className="sv-sheet" {...unfold}>
      <div className="sv-sheet-in">
        {label && <span className="sv-sheet-label">{label}</span>}
        {real ? <>{top && <TopAnswer d={real} options={page.options} />}<Bars d={real} options={page.options} /></> : <p className="muted small">No answer counts for this question yet.</p>}
        <div className="sv-sheet-actions">
          <AddToSurvey questionIds={[q.id]} surveyTitle={c.title} />
          {!isDraftOwn(q) && <Link className="btn ghost sm" to="/questions/$" params={{ _splat: q.id }}><span className="arrow">Open question</span></Link>}
        </div>
      </div>
    </motion.div>
  )
}

function Tick({ q, c }: { q: QuestionRef; c: Paper }) {
  return (
    <label className="sv-tick" title="Tick to take this question">
      <input type="checkbox" checked={c.picked.has(q.id)} onChange={() => c.toggle(q.id)} />
      <span className="sr-only">Tick this question</span>
    </label>
  )
}

function Single({ q, n, c }: { q: QuestionRef; n: string; c: Paper }) {
  const { ref, page } = useQuestionNear(q.id)
  const [open, setOpen] = useState(false)
  const top = page ? mostCommon(page) : null
  return (
    <motion.li ref={ref} className={c.picked.has(q.id) ? 'sv-item on' : 'sv-item'} {...inView}>
      <Tick q={q} c={c} />
      <span className="sv-num">{n}</span>
      <div className="sv-ask">
        <p className="sv-text"><Marked text={q.text} q={c.term} /></p>
        {page ? <Response kind={q.kind} options={page.options} top={top} /> : <div className="sv-wait" />}
        {page && (
          <button type="button" className="sv-peek" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            {top ? 'How people answered' : 'Use this question'}<span aria-hidden>▾</span>
          </button>
        )}
        <AnimatePresence initial={false}>{open && page && <AnswerSheet q={q} page={page} c={c} top={false} />}</AnimatePresence>
      </div>
      <Note top={top} />
    </motion.li>
  )
}

// A battery as on paper: the opening once, then a grid with one row per item and the answer scale as columns.
// An item's name unfolds its own answer sheet under the grid.
function Battery({ stem, qs, n, c }: { stem: string; qs: QuestionRef[]; n: string; c: Paper }) {
  const { ref, near, page } = useQuestionNear(qs[0].id)
  const [open, setOpen] = useState<string | null>(null)
  const scale = page?.options.filter(o => !o.missing) ?? []
  const numbered = isScale(scale)
  const openQ = qs.find(q => q.id === open)
  return (
    <motion.li ref={ref} className="sv-item sv-battery" {...inView}>
      <span className="sv-num">{n}</span>
      <div className="sv-ask">
        <p className="sv-text"><Marked text={stem} q={c.term} /></p>
        <table className="sv-grid" style={{ '--cols': scale.length } as CSSProperties}>
          {scale.length > 0 && (
            <thead><tr><th><span className="sr-only">Item</span></th>{scale.map(o => <th key={o.code} scope="col">{numbered ? o.code : o.label}</th>)}</tr></thead>
          )}
          <tbody>
            {qs.map((q, i) => (
              <GridRow key={q.id} q={q} letter={String.fromCharCode(97 + i)} scale={scale} near={near} c={c}
                open={open === q.id} onOpen={() => setOpen(o => (o === q.id ? null : q.id))} />
            ))}
          </tbody>
          {numbered && (
            <tfoot><tr><td /><td colSpan={scale.length}><div className="ans-ends"><span>{scale[0].label}</span><span>{scale.at(-1)!.label}</span></div></td></tr></tfoot>
          )}
        </table>
        <AnimatePresence initial={false} mode="wait">
          {openQ && <GridSheet key={openQ.id} q={openQ} letter={String.fromCharCode(97 + qs.indexOf(openQ))} c={c} />}
        </AnimatePresence>
      </div>
    </motion.li>
  )
}

function GridRow({ q, letter, scale, near, c, open, onOpen }: { q: QuestionRef; letter: string; scale: Option[]; near: boolean; c: Paper; open: boolean; onOpen: () => void }) {
  const page = useQuery({ queryKey: ['question', q.id], queryFn: () => api.getQuestion(q.id), enabled: near })
  const top = page.data ? mostCommon(page.data) : null
  return (
    <tr className={[c.picked.has(q.id) && 'on', open && 'open'].filter(Boolean).join(' ') || undefined}>
      <th scope="row">
        <Tick q={q} c={c} />
        <span className="sv-letter">{letter}</span>
        <button type="button" className="sv-item-name" aria-expanded={open} onClick={onOpen}><Marked text={q.item ?? q.text} q={c.term} /></button>
      </th>
      {scale.map(o => <td key={o.code}><i data-code={o.code} {...pencil(top, o.code)} /></td>)}
    </tr>
  )
}

function GridSheet({ q, letter, c }: { q: QuestionRef; letter: string; c: Paper }) {
  const page = useQuery({ queryKey: ['question', q.id], queryFn: () => api.getQuestion(q.id) })
  return page.data ? <AnswerSheet q={q} page={page.data} label={`${letter}) ${q.item ?? q.text}`} c={c} /> : null
}

// A survey read like the paper it was: the cover, lettered sections, numbered questions with their answer spaces,
// the most common answers pencilled in. Tick questions to take them; the tray at the bottom adds them.
export function SurveyPage() {
  const { id } = route.useParams()
  const page = useQuery({ queryKey: ['survey', id], queryFn: () => api.getSurvey(id) })
  const [find, setFind] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [reading, setReading] = useState('A')
  const progress = useSpring(useScroll().scrollYProgress, { stiffness: 120, damping: 30 })
  const term = find.trim().toLowerCase()
  const tick = (ids: string[], on: boolean) => setPicked(old => { const next = new Set(old); ids.forEach(i => (on ? next.add(i) : next.delete(i))); return next })
  const toggle = (qid: string) => tick([qid], !picked.has(qid))

  // the contents follow the section in the middle of the screen
  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setReading(e.target.id.replace('section-', ''))), { rootMargin: '-40% 0px -55% 0px' })
    document.querySelectorAll('.sv-section').forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [page.data, term])

  if ((page.error as { error?: string } | null)?.error === 'not_found') {
    return (
      <div className="page-head">
        <span className="eyebrow">Survey</span>
        <h1>We can't find <em>this survey</em></h1>
        <p className="lede">The link may be wrong, or the survey was removed.</p>
        <div className="actions"><Link to="/search" search={{ q: '' }} className="btn accent"><span className="arrow">Search surveys</span></Link></div>
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <motion.div className="sv-progress" style={{ scaleX: progress }} aria-hidden />
      <Show q={page}>
        {p => {
          const s = p.survey
          const all = p.sections.flatMap(x => x.questions)
          const c: Paper = { picked, toggle, term, title: s.title }
          // numbers are given before filtering, so A3 stays A3 while searching
          const paper = p.sections.map((sec, si) => {
            const letter = LETTERS[si] ?? String(si + 1)
            return { ...sec, letter, groups: byStem(sec.questions).map((g, gi) => ({ ...g, n: `${letter}${gi + 1}` })) }
          })
          const shown = paper
            .map(sec => ({ ...sec, groups: sec.groups.map(g => ({ ...g, qs: g.qs.filter(q => matches(q, term)) })).filter(g => g.qs.length) }))
            .filter(sec => sec.groups.length)
          const found = shown.reduce((n, sec) => n + sec.groups.reduce((m, g) => m + g.qs.length, 0), 0)
          const facts: [string, string][] = [
            ['Fieldwork', years(s)], ['Countries', s.country ? country(s.country) : 'Several'],
            ['Respondents', s.nRespondents?.toLocaleString('en') ?? 'Not given'], ['Questions', String(all.length)],
          ]
          return (
            <div className="pg-survey">
              <div className="sv-bar">
                <Back />
                <label className="sv-find">
                  <span className="sr-only">Find in this survey</span>
                  <svg viewBox="0 0 20 20" aria-hidden><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" /></svg>
                  <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Find in this survey" autoComplete="off" />
                  {term && <span className="sv-found" role="status">{found} of {all.length}</span>}
                </label>
              </div>

              <div className="sv-col">
                <div className="sv-desk">
                  <motion.article className="sv-paper" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>
                    <header className="sv-cover">
                      <div className="sv-cover-top"><span>{sourceName(s)}</span><span>Questionnaire</span></div>
                      <h1>{s.title}</h1>
                      {p.abstract && <p className="sv-abstract">{p.abstract}</p>}
                      <dl className="sv-fields">
                        {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                        <div><dt>Data</dt><dd><LevelTag level={s.dataLevel} /></dd></div>
                      </dl>
                      <p className="sv-legend"><i aria-hidden /> Pencilled in sage: the answer most people gave. Tick a question to take it.</p>
                    </header>

                    {all.length === 0 && <p className="sv-empty">No questions from this survey are in the library yet.</p>}
                    {term && found === 0 && <p className="sv-empty">No question here mentions “{find.trim()}”. <button type="button" className="sv-link" onClick={() => setFind('')}>Clear</button></p>}

                    {shown.map(sec => {
                      const ids = sec.groups.flatMap(g => g.qs.map(q => q.id))
                      const allOn = ids.every(i => picked.has(i))
                      return (
                        <section key={sec.letter} id={`section-${sec.letter}`} className="sv-section" aria-label={`Section ${sec.letter}: ${sec.name}`}>
                          <motion.div className="sv-section-head" {...inView}>
                            <div><span>Section {sec.letter}</span><h2>{sec.name}</h2></div>
                            <button type="button" className="sv-tick-all" aria-pressed={allOn} onClick={() => tick(ids, !allOn)}>
                              {allOn ? 'Untick section' : `Tick all ${ids.length}`}
                            </button>
                          </motion.div>
                          <ol className="sv-items">
                            {sec.groups.map(g => g.stem
                              ? <Battery key={g.n} stem={g.stem} qs={g.qs} n={g.n} c={c} />
                              : <Single key={g.n} q={g.qs[0]} n={g.n} c={c} />)}
                          </ol>
                        </section>
                      )
                    })}

                    <footer className="sv-colophon">
                      <dl>
                        <div><dt>Source</dt><dd>{s.sourceUrl ? <a href={s.sourceUrl}>{sourceName(s)} ↗</a> : sourceName(s)}</dd></div>
                        <div><dt>Licence</dt><dd>{s.licence ?? 'Not stated. Check the source before reuse.'}</dd></div>
                        {p.keywords.length > 0 && <div><dt>Topics</dt><dd className="chips">{p.keywords.map(k => <Link key={k} to="/search" search={{ q: k }} className="tag">{k}</Link>)}</dd></div>}
                      </dl>
                      <span className="sv-page">OpenForm · {all.length} questions, word for word</span>
                    </footer>
                  </motion.article>
                </div>

                {/* the ticks, always in reach at the bottom of the screen while the paper is */}
                <AnimatePresence>
                  {picked.size > 0 && (
                    <motion.div className="sv-tray" role="region" aria-label="Ticked questions"
                      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={{ duration: 0.3, ease: EASE }}>
                      <span className="sv-tray-count"><b>{picked.size}</b> ticked</span>
                      <AddToSurvey key={[...picked].join()} questionIds={[...picked]} surveyTitle={s.title} primary label="Add to my survey" />
                      <button type="button" className="sv-link" onClick={() => setPicked(new Set())}>Clear</button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <motion.aside className="sv-rail" aria-label="Use this survey" initial="hidden" animate="show" variants={fade}>
                {paper.length > 0 && (
                  <nav className="sv-contents" aria-label="Contents">
                    <span className="eyebrow">Contents</span>
                    {paper.map(sec => (
                      <a key={sec.letter} href={`#section-${sec.letter}`} aria-current={reading === sec.letter ? 'location' : undefined}>
                        {reading === sec.letter && <motion.span layoutId="sv-reading" className="sv-reading" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                        <b>{sec.letter}</b>{sec.name}<span>{sec.groups.reduce((n, g) => n + g.qs.length, 0)}</span>
                      </a>
                    ))}
                  </nav>
                )}
                {all.length > 0 && (
                  <div className="sv-take">
                    <span className="eyebrow">Take questions</span>
                    <p>Tick questions on the paper, or a whole section. They go into your draft survey word for word, ready to send as a Google Form.</p>
                    {all.length <= LIMIT && picked.size === 0 && <AddToSurvey key="all" questionIds={all.map(q => q.id)} surveyTitle={s.title} label={`Add all ${all.length}`} />}
                  </div>
                )}
                <AccessBlock access={p.access} surveyId={s.id} />
                <Link to="/compare" search={{ a: s.id, b: '' }} className="btn ghost sm"><span className="arrow">Compare with another survey</span></Link>
              </motion.aside>
            </div>
          )
        }}
      </Show>
    </MotionConfig>
  )
}
