import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ListKeyEvent, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { motion, MotionConfig, useInView } from 'motion/react'
import type { DataLevel, Distribution, Facet, Kind, Option, QuestionPage, QuestionRef, SurveySummary } from '@contract/api'
import { api } from '../api'
import {
  AddToSurvey, boxNumber, country, isDraftOwn, isScale, KIND_LABEL, LEVEL, LevelTag, Marked, mostCommon, realCounts, Response, Show, sourceName,
  topAnswer, TopAnswer, whole, years,
} from './common'
import { EASE, Words } from './landing-motion'
import './search.css'

const route = getRouteApi('/search')
const EXAMPLES = ['trust in police', 'exam stress', 'social media use', 'job satisfaction']
const FACETS: Facet[] = ['source', 'kind', 'dataLevel']
const FACET_ALL: Record<Facet, string> = { source: 'All sources', kind: 'All answer types', dataLevel: 'Any data' }
const valueName = (f: Facet, v: string) =>
  f === 'dataLevel' ? LEVEL[v as DataLevel] : f === 'kind' ? KIND_LABEL[v as Kind] : sourceName({ source: v } as SurveySummary)
const fmt = (n: number) => n.toLocaleString('en')
const place = (s: SurveySummary) => (s.country ? country(s.country) : 'Several countries')

// From this width a click previews a question beside the list; below it, a click opens the question page.
const wideQuery = matchMedia('(min-width: 1024px)')
const useWide = () => useSyncExternalStore(cb => { wideQuery.addEventListener('change', cb); return () => wideQuery.removeEventListener('change', cb) }, () => wideQuery.matches)

// Motion: short, one direction (up into place), and a spring only where something follows the visitor's choice.
const SLIDE = { type: 'spring', stiffness: 520, damping: 42 } as const
const list = { show: { transition: { staggerChildren: 0.045 } } }
const item = { hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } } }

const SearchIcon = () => <svg className="ps-icon" viewBox="0 0 20 20" aria-hidden><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" /></svg>

const short = (x: QuestionRef) => (x.item ? `…${x.item}?` : x.text)

// A search tool, not a second landing page: the box, questions first with a live preview, surveys one tab away.
export function SearchPage() {
  const { q } = route.useSearch()
  const navigate = route.useNavigate()
  // "/" jumps to the search box from anywhere on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, select, textarea')) return
      e.preventDefault()
      document.getElementById('q')?.focus()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
  const box = (
    <form className="prompt" role="search" onSubmit={e => { e.preventDefault(); navigate({ search: { q: String(new FormData(e.currentTarget).get('q') ?? '').trim() } }) }}>
      <SearchIcon />
      <label htmlFor="q" className="sr-only">Search questions</label>
      <input id="q" name="q" type="search" defaultValue={q} key={q} placeholder="Search questions" autoComplete="off" autoFocus={!q} />
      <kbd className="ps-kbd" aria-hidden>/</kbd>
      <button className="btn accent">Search</button>
    </form>
  )
  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-search">{q ? <Results key={q} q={q} box={box} /> : <Start box={box} />}</div>
    </MotionConfig>
  )
}

const Chips = ({ items }: { items: string[] }) => items.map(x => (
  <motion.span key={x} variants={item}><Link to="/search" search={{ q: x.toLowerCase() }} className="tag">{x}</Link></motion.span>
))

function Start({ box }: { box: ReactNode }) {
  const home = useQuery({ queryKey: ['home'], queryFn: () => api.home() })
  return (
    <motion.div className="ps-start" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06, delayChildren: 0.35 } } }}>
      <motion.span className="eyebrow" variants={item}>{home.data ? `${fmt(home.data.questions)} questions · ${fmt(home.data.surveys)} surveys` : 'Survey library'}</motion.span>
      <h1><Words text="What do you want" /> <em><Words text="to ask?" delay={0.24} /></em></h1>
      <motion.p className="muted" variants={item}>Search real survey questions, word for word. See how people answered before you reuse one.</motion.p>
      <motion.div className="ps-start-box" variants={item}>{box}</motion.div>
      <motion.div className="ps-chips" variants={list}><span className="eyebrow">Try</span><Chips items={EXAMPLES} /></motion.div>
      {home.data && <motion.div className="ps-chips" variants={list}><span className="eyebrow">Topics</span><Chips items={home.data.topics} /></motion.div>}
    </motion.div>
  )
}

// A question as a slip on its questionnaire's sheet: its number, its words, and in the margin the answer most
// people gave (loaded once the slip scrolls near). On wide screens a click shows its answer sheet beside the list.
function Slip({ x, n, q, on, onPick }: { x: QuestionRef; n: number; q: string; on: boolean; onPick: () => void }) {
  const ref = useRef<HTMLLIElement>(null)
  const near = useInView(ref, { once: true, margin: '200px' })
  const page = useQuery({ queryKey: ['question', x.id], queryFn: () => api.getQuestion(x.id), enabled: near })
  const top = page.data ? mostCommon(page.data) : null
  return (
    <motion.li ref={ref} className={on ? 'ps-slip on' : 'ps-slip'} variants={item}>
      {on && <motion.span layoutId="ps-sel" className="ps-sel" transition={SLIDE} aria-hidden />}
      <span className="ps-n">{n}</span>
      <div className="ps-slip-text">
        {x.item && x.stem && <span className="ps-stem">{x.stem}</span>}
        {isDraftOwn(x)
          ? <span className="ps-q"><Marked text={short(x)} q={q} /></span>
          : <Link className="ps-q ps-stretch" to="/questions/$" params={{ _splat: x.id }} onFocus={onPick}
              onClick={e => { if (wideQuery.matches && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); onPick() } }}>
              <Marked text={short(x)} q={q} />
            </Link>}
        <span className="ps-kind">{KIND_LABEL[x.kind]}</span>
        <div className="ps-row-add"><AddToSurvey questionIds={[x.id]} searchText={q} /></div>
      </div>
      <span className="ps-pencil" aria-label={top ? `${top.share.toFixed(0)}% chose ${top.label}` : undefined}>
        {top && <><b>{top.share.toFixed(0)}%</b><span>{top.label}</span></>}
      </span>
    </motion.li>
  )
}

// The printed answer space and how people answered, as one picture: a scale's boxes carry a column chart,
// each choice carries its own bar. The most common answer is the dark one. Hover a column for its share.
function AnswerChart({ kind, options, d }: { kind: Kind; options: Option[]; d: Distribution }) {
  const shown = options.filter(o => !o.missing)
  const total = shown.reduce((n, o) => n + (d.counts[o.code] ?? 0), 0) || 1
  const share = (o: Option) => (100 * (d.counts[o.code] ?? 0)) / total
  const max = Math.max(...shown.map(share)) || 1
  const top = topAnswer(d, options).code
  if ((kind === 'single' || kind === 'multi') && isScale(shown)) {
    return (
      <figure className="ans-chart">
        <div className="ans-cols">
          {shown.map(o => (
            <div key={o.code} className={o.code === top ? 'top' : undefined}>
              <span className="ans-pct">{share(o).toFixed(0)}%</span>
              <i style={{ height: `${(share(o) / max) * 100}%` }} />
              <b>{boxNumber(o)}</b>
            </div>
          ))}
        </div>
        <figcaption className="ans-ends"><span>{shown[0].label}</span><span>{shown.at(-1)!.label}</span></figcaption>
      </figure>
    )
  }
  return (
    <ul className={`ans-rows ${kind}`}>
      {shown.map(o => (
        <li key={o.code} className={o.code === top ? 'top' : undefined}>
          <i aria-hidden /><span>{o.label}</span>
          <span className="ans-track"><span style={{ width: `${(share(o) / max) * 100}%` }} /></span>
          <b>{share(o).toFixed(1)}%</b>
        </li>
      ))}
    </ul>
  )
}

// The answer sheet beside the list: the question as printed, how people answered on its own answer space
// (by country when the survey has it), and the two things to do with it. Short enough to never scroll inside.
function Sheet({ x, q, p }: { x: QuestionRef; q: string; p: QuestionPage | undefined }) {
  const [group, setGroup] = useState(0)
  const s = x.survey
  const d = p && (p.distributions[group] ?? whole(p))
  const real = p && d && realCounts(d, p.options)
  return (
    <motion.div className="ps-sheet-body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }}>
      <div className="ps-pv-top"><span>{sourceName(s)} · {years(s)}</span><span>{place(s)}</span></div>
      {x.stem && <p className="ps-stem-full" title={x.stem}>{x.stem}</p>}
      <h2 className={short(x).length > 90 ? 'long' : undefined}>{short(x)}</h2>
      <div className="ps-pv-actions">
        <AddToSurvey questionIds={[x.id]} searchText={q} label="Add to my survey" primary />
        {!isDraftOwn(x) && <Link to="/questions/$" params={{ _splat: x.id }} className="btn ghost"><span className="arrow">Open</span></Link>}
      </div>
      <div className="ps-pv-answers">
        <div className="ps-pv-answers-head">
          <span className="eyebrow">How people answered</span>
          {p && p.distributions.length > 1 && (
            <label className="ps-group">
              <span className="sr-only">Show answers from</span>
              <select value={group} onChange={e => setGroup(Number(e.target.value))}>
                {p.distributions.map((g, i) => <option key={g.by + g.group} value={i}>{g.by === 'all' ? 'All respondents' : country(g.group)}</option>)}
              </select>
            </label>
          )}
        </div>
        {!p ? <div className="ps-wait" /> : real ? (
          <>
            <TopAnswer d={real} options={p.options} />
            <AnswerChart kind={x.kind} options={p.options} d={real} />
            <p className="ps-total">
              {Object.values(real.counts).reduce((a, b) => a + b, 0).toLocaleString('en')} answers
              {p.sameWording.length > 0 && <span className="ps-proven">Same wording in {p.sameWording.length} other {p.sameWording.length === 1 ? 'survey' : 'surveys'}</span>}
            </p>
          </>
        ) : (
          <>
            <Response kind={x.kind} options={p.options} top={null} compact />
            <p className="muted small">{p.access.kind === 'metadata' ? 'This survey shares its questions, not its answers.' : 'No answer counts for this question yet.'}</p>
          </>
        )}
      </div>
      <Link to="/surveys/$id" params={{ id: s.id }} className="ps-pv-survey">
        <span className="eyebrow">From the questionnaire</span>
        <span>{s.title}</span>
        <span className="ps-meta"><span>{s.nRespondents ? `${fmt(s.nRespondents)} people` : 'People unknown'}</span><span>{LEVEL[s.dataLevel]}</span></span>
      </Link>
    </motion.div>
  )
}

// Stays mounted while the visitor moves through the list, so only the sheet's content changes (and crossfades).
function Preview({ x, q }: { x: QuestionRef; q: string }) {
  const page = useQuery({ queryKey: ['question', x.id], queryFn: () => api.getQuestion(x.id) })
  return (
    <aside className="ps-preview" aria-label="Answer sheet">
      <span className="ps-preview-back" aria-hidden />
      <div className="ps-preview-sheet"><Sheet key={x.id} x={x} q={q} p={page.data} /></div>
    </aside>
  )
}

// A survey as a sheet of paper: faint lines until you point at it, then it lifts and its first questions show
// (loaded on that first point, so opening the survey afterwards is instant).
// Touch screens have no pointing, so there a sheet fills in once it scrolls into view.
const touch = matchMedia('(hover: none)').matches
function SurveyPaper({ s }: { s: SurveySummary }) {
  const ref = useRef<HTMLLIElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.6 })
  const [peek, setPeek] = useState(false)
  const page = useQuery({ queryKey: ['survey', s.id], queryFn: () => api.getSurvey(s.id), enabled: peek || (touch && seen) })
  const first = page.data?.sections.flatMap(x => x.questions).slice(0, 3)
  return (
    <motion.li ref={ref} className="ps-paper" variants={item} onPointerEnter={() => setPeek(true)} onFocus={() => setPeek(true)}>
      <span className="ps-sheet-back" aria-hidden />
      <div className="ps-sheet">
        <span className="ps-src">{sourceName(s)} · {years(s)}</span>
        <Link className="ps-sheet-title ps-stretch" to="/surveys/$id" params={{ id: s.id }}>{s.title}</Link>
        <ol className={first ? 'ps-peek on' : 'ps-peek'} aria-label={first ? 'First questions' : undefined}>
          {first ? first.map((q, i) => <li key={q.id}><b>{i + 1}</b><span>{short(q)}</span></li>) : [0, 1, 2].map(i => <li key={i} aria-hidden><b>{i + 1}</b><i /></li>)}
        </ol>
        <span className="ps-sheet-foot"><LevelTag level={s.dataLevel} /><span>{place(s)}{s.nRespondents ? ` · ${fmt(s.nRespondents)} people` : ''}</span></span>
      </div>
    </motion.li>
  )
}

const ORDER: DataLevel[] = ['rows', 'counts', 'none']

// Up and down arrows walk the rows of a list (focus follows, and on wide screens the preview with it).
function walk(e: ListKeyEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const links = [...e.currentTarget.querySelectorAll<HTMLElement>('.ps-q[href]')]
  const next = links[links.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]
  if (next) { e.preventDefault(); next.focus() }
}

function Results({ q, box }: { q: string; box: ReactNode }) {
  const s = route.useSearch()
  const navigate = route.useNavigate()
  const wide = useWide()
  const [sel, setSel] = useState(0)
  const { tab, source, kind, dataLevel, page = 1 } = s
  const result = useQuery({
    queryKey: ['search', q, source, kind, dataLevel, page],
    queryFn: () => api.search({ q, tab: 'questions', source, kind, dataLevel, page }),
    placeholderData: keepPreviousData, // a filter change dims the old results instead of blanking the page
  })
  const active = FACETS.filter(f => s[f])
  const withFilter = (f: Facet, v?: string) => ({ ...s, [f]: v, page: undefined }) as typeof s
  const tabs = [
    { label: 'Questions', on: !tab, to: { ...s, tab: undefined, page: undefined } },
    { label: 'Surveys', on: !!tab, to: { ...s, tab: 'surveys' as const, page: undefined } },
  ]

  return (
    <>
      <h1 className="sr-only">Results for “{q}”</h1>
      {box}
      <Show q={result}>
        {r => {
          const surveys = [...r.surveys].sort((a, b) => ORDER.indexOf(a.dataLevel) - ORDER.indexOf(b.dataLevel))
          const questions = r.groups.flatMap(g => g.questions)
          const picked = questions[Math.min(sel, questions.length - 1)]
          const preview = wide && !tab && picked
          const shown = tab === 'surveys' ? surveys.length : questions.length
          const counts = [r.total, surveys.length]
          return (
            <div className="ps-results" aria-busy={result.isFetching}>
              <div className="ps-tools">
                <nav className="ps-tabs" aria-label="Result type">
                  {tabs.map((t, i) => (
                    <Link key={t.label} to="/search" search={t.to} aria-current={t.on ? 'page' : undefined}>
                      {t.on && <motion.span layoutId="ps-tab" className="ps-tab-on" transition={SLIDE} aria-hidden />}
                      {t.label} <span>{fmt(counts[i])}</span>
                    </Link>
                  ))}
                </nav>
                <div className="ps-filters" role="group" aria-label="Filters">
                  {FACETS.map(f => (
                    <label key={f} className={s[f] ? 'ps-select on' : 'ps-select'}>
                      <span className="sr-only">{FACET_ALL[f]}</span>
                      <select value={s[f] ?? ''} onChange={e => { setSel(0); navigate({ search: withFilter(f, e.target.value || undefined) }) }}>
                        <option value="">{FACET_ALL[f]}</option>
                        {r.facets[f].map(v => <option key={v.value} value={v.value}>{valueName(f, v.value)} ({v.count})</option>)}
                      </select>
                    </label>
                  ))}
                  {active.length > 0 && <Link to="/search" search={{ q, tab }} className="ps-clear">Clear</Link>}
                </div>
              </div>

              {shown === 0 ? (
                <div className="ps-empty" role="status">
                  <h2>No {tab ?? 'questions'} found{active.length ? ' with these filters' : ''}.</h2>
                  {active.length
                    ? <p className="muted">Remove a filter, or <Link to="/search" search={{ q, tab }}>clear them all</Link>.</p>
                    : <><p className="muted">Try fewer or more general words, or one of these:</p><motion.div className="chips" initial="hidden" animate="show" variants={list}><Chips items={EXAMPLES} /></motion.div></>}
                </div>
              ) : tab === 'surveys' ? (
                <motion.ul key="surveys" className="ps-papers" initial="hidden" animate="show" variants={list}>
                  {surveys.map(x => <SurveyPaper key={x.id} s={x} />)}
                </motion.ul>
              ) : (
                <div className={preview ? 'ps-split' : undefined}>
                  <div>
                    <motion.div key="questions" className="ps-sheets" onKeyDown={walk} initial="hidden" animate="show" variants={list}>
                      {r.groups.map(g => (
                        <motion.section key={g.survey.id} className="ps-group-sheet" variants={item} aria-label={g.survey.title}>
                          <header className="ps-group-head">
                            <span className="ps-src">{sourceName(g.survey)} · {years(g.survey)}</span>
                            <Link to="/surveys/$id" params={{ id: g.survey.id }} className="ps-group-title">{g.survey.title}</Link>
                            <span className="ps-group-count">{g.questions.length}</span>
                          </header>
                          <motion.ol className="ps-slips" variants={list}>
                            {g.questions.map(x => {
                              const i = questions.indexOf(x)
                              return <Slip key={x.id} x={x} n={i + 1 + (r.page - 1) * 10} q={q} on={!!preview && x === picked} onPick={() => setSel(i)} />
                            })}
                          </motion.ol>
                        </motion.section>
                      ))}
                    </motion.div>
                    {r.pages > 1 && (
                      <nav className="ps-pager" aria-label="Pages">
                        {r.page > 1 ? <Link to="/search" search={{ ...s, page: r.page - 1 }} className="btn ghost sm" onClick={() => setSel(0)}>← Previous</Link> : <span />}
                        <span className="muted small">Page {r.page} of {r.pages}</span>
                        {r.page < r.pages ? <Link to="/search" search={{ ...s, page: r.page + 1 }} className="btn ghost sm" onClick={() => setSel(0)}>Next →</Link> : <span />}
                      </nav>
                    )}
                    {preview && <p className="ps-hint"><kbd>↑</kbd><kbd>↓</kbd> move through results · <kbd>/</kbd> search again</p>}
                  </div>
                  {preview && <Preview x={picked} q={q} />}
                </div>
              )}
            </div>
          )
        }}
      </Show>
    </>
  )
}
