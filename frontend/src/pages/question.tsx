import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { motion, MotionConfig } from 'motion/react'
import type { QuestionPage as Page, QuestionRef } from '@contract/api'
import { api } from '../api'
import {
  AccessBlock, AddToSurvey, AnswerFormat, Back, Bars, country, isDraftOwn, KIND_LABEL, LevelTag, realCounts, Show, sourceName, SurveyMeta,
  TopAnswer, years,
} from './common'
import { EASE } from './landing-motion'
import './question.css'

const route = getRouteApi('/questions/$')
const rise = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } }
const stagger = { show: { transition: { staggerChildren: 0.06 } } }
// the side only fades: a transform on it would carry the phone's fixed Add bar along while it runs
const fade = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.5, ease: EASE } } }

// Same wording first, then similar by score; one list, at most 10, each question once.
function otherVersions(p: Page): { q: QuestionRef; tag: string }[] {
  const seen = new Set([p.question.id])
  const all = [
    ...p.sameWording.map(q => ({ q, tag: 'Same wording' })),
    ...[...p.similar].sort((a, b) => b.score - a.score)
      .map(s => ({ q: s.question, tag: s.status === 'verified' ? 'Confirmed' : `${Math.round(s.score * 100)}% similar` })),
  ]
  return all.filter(x => !seen.has(x.q.id) && seen.add(x.q.id)).slice(0, 10)
}

// A question to reuse: what it says, how people answered, other versions. The action and its survey stay
// in view on the side (a bar at the bottom on phones).
export function QuestionPage() {
  const id = route.useParams()._splat ?? ''
  const page = useQuery({ queryKey: ['question', id], queryFn: () => api.getQuestion(id) })
  const [group, setGroup] = useState(0)

  if ((page.error as { error?: string } | null)?.error === 'not_found') {
    return (
      <div className="pg-question pq-missing">
        <span className="eyebrow">Question not found</span>
        <h1>This question is <em>not here</em></h1>
        <p className="lede">It may have been removed, or the link is incomplete. Search the library to find it again.</p>
        <div><Link to="/search" search={{ q: '' }} className="btn accent"><span className="arrow">Search questions</span></Link></div>
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <Show q={page}>
        {p => {
          const { question: q, survey: s } = p
          const d = p.distributions[Math.min(group, p.distributions.length - 1)]
          const real = d && realCounts(d, p.options)
          const shown = p.options.filter(o => !o.missing)
          const all = d ? Object.values(d.counts).reduce((a, b) => a + b, 0) || 1 : 1
          const missing = p.options.filter(o => o.missing).map(o => `${o.label}${d ? ` ${((100 * (d.counts[o.code] ?? 0)) / all).toFixed(1)}%` : ''}`)
          const versions = otherVersions(p)
          const title = q.item ? `…${q.item}?` : q.text
          return (
            <motion.div className="pg-question" initial="hidden" animate="show" variants={stagger}>
              <motion.header className="pq-head" variants={rise}>
                <Back />
                <span className="pq-src">{sourceName(s)} · {years(s)} · {s.country ? country(s.country) : 'Several countries'}</span>
                <h1 className={title.length > 90 ? 'long' : undefined}>{title}</h1>
                {q.stem && (
                  <div className="pq-wording">
                    <span className="eyebrow">Exact wording</span>
                    <p>{q.text}</p>
                  </div>
                )}
                <div className="pq-tags">
                  <span className="tag">{KIND_LABEL[q.kind]}</span>
                  {shown.length > 0 && <span className="tag">{shown.length} options</span>}
                  <LevelTag level={s.dataLevel} />
                </div>
              </motion.header>

              <motion.aside className="pq-side" aria-label="Use this question" variants={fade}>
                <div className="act-card">
                  <AddToSurvey questionIds={[q.id]} surveyTitle={s.title} label="Add to my survey" primary />
                  <p className="muted small">Copies the exact wording and answer options into your draft survey.</p>
                </div>
                <Link to="/surveys/$id" params={{ id: s.id }} className="pq-survey">
                  <span className="eyebrow">Asked in</span>
                  <span className="pq-survey-title">{s.title}</span>
                  <SurveyMeta s={s} />
                  <dl className="pq-facts">
                    {q.section && <><dt>Section</dt><dd>{q.section}</dd></>}
                    <dt>Variable</dt><dd className="pq-var">{q.varName}</dd>
                  </dl>
                </Link>
                <AccessBlock access={p.access} surveyId={s.id} />
              </motion.aside>

              <div className="pq-main">
                <motion.section className="pq-answers" aria-labelledby="pq-answers" variants={rise}>
                  <div className="pq-section-head">
                    <h2 id="pq-answers">{d ? <>How people <em>answered</em></> : <>Answer <em>options</em></>}</h2>
                    {d && p.distributions.length > 1 && (
                      <label className="pq-group">
                        <span className="sr-only">Show answers from</span>
                        <select value={group} onChange={e => setGroup(Number(e.target.value))}>
                          {p.distributions.map((x, i) => <option key={x.by + x.group} value={i}>{x.by === 'all' ? 'All respondents' : country(x.group)}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  {real ? (
                    <>
                      <TopAnswer d={real} options={p.options} />
                      <Bars d={real} options={p.options} />
                    </>
                  ) : <AnswerFormat kind={q.kind} options={p.options} />}
                  {missing.length > 0 && <p className="pq-note">{d ? 'Not counted above' : 'Also recorded, not read out'}: {missing.join(' · ')}</p>}
                </motion.section>

                <motion.section className="pq-versions" aria-labelledby="pq-versions" variants={rise}>
                  <div className="pq-section-head">
                    <h2 id="pq-versions">Other <em>versions</em></h2>
                    {versions.length > 0 && <span className="pq-count">{versions.length}</span>}
                  </div>
                  {versions.length > 0 ? (
                    <>
                      <p className="muted small">The same question in other surveys. Similar ones are suggested by AI; “Confirmed” ones were checked by students.</p>
                      <motion.ul className="pq-list" variants={stagger}>
                        {versions.map(({ q: v, tag }) => (
                          <motion.li key={v.id} className="pq-row" variants={rise}>
                            <div className="pq-row-text">
                              <span className="pq-src">{sourceName(v.survey)} · {years(v.survey)}</span>
                              {isDraftOwn(v)
                                ? <span className="pq-q">{v.item ? `…${v.item}?` : v.text}</span>
                                : <Link className="pq-q pq-stretch" to="/questions/$" params={{ _splat: v.id }}>{v.item ? `…${v.item}?` : v.text}</Link>}
                              <span className={`tag ${tag === 'Same wording' ? 'ok' : tag === 'Confirmed' ? 'pq-confirmed' : 'pq-sim'}`}>{tag}</span>
                            </div>
                            <div className="pq-row-add"><AddToSurvey questionIds={[v.id]} surveyTitle={s.title} /></div>
                          </motion.li>
                        ))}
                      </motion.ul>
                    </>
                  ) : (
                    <p className="muted">No other versions found yet. As more surveys join the library, matches will show here.</p>
                  )}
                </motion.section>
              </div>
            </motion.div>
          )
        }}
      </Show>
    </MotionConfig>
  )
}
