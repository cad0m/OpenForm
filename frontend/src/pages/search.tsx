import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import type { DataLevel, Kind, SurveySummary } from '@contract/api'
import { api } from '../api'
import { AddToSurvey, KIND_LABEL, LEVEL, LevelTag, QuestionLink, Show, sourceName, years } from './common'

const route = getRouteApi('/')
const EXAMPLES = ['trust in police', 'exam stress', 'social media use', 'job satisfaction']
const STEPS = ['Find a survey on your topic', 'Reuse its questions in your own survey', 'Share your data, earn credits']
const WAYS = [
  { to: '/forms' as const, title: 'Build a survey', text: 'Pick tested questions, add your own, send it as a Google Form.' },
  { to: '/upload' as const, title: 'Share data', text: 'Upload your survey and its data, earn credits once it is published.' },
  { to: '/earn' as const, title: 'Earn credits', text: 'Answer forms or check if two questions mean the same.' },
]

// Empty search box: what the site is and where to start. Otherwise: surveys first, then questions to reuse.
export function SearchPage() {
  const { q } = route.useSearch()
  const navigate = route.useNavigate()
  const go = (value: string) => navigate({ search: { q: value } })
  return (
    <>
      <header className={q ? 'page-head' : 'page-head hero'}>
        {!q && <h1>Find a survey <em>before you write one.</em></h1>}
        {!q && <p className="lede">Search real survey questions, see how people answered, and reuse what already works.</p>}
        <form className="prompt" role="search" onSubmit={e => { e.preventDefault(); go(String(new FormData(e.currentTarget).get('q') ?? '')) }}>
          <label htmlFor="q" className="sr-only">Search questions</label>
          <input id="q" name="q" defaultValue={q} key={q} placeholder="Search a topic, e.g. trust in police" autoComplete="off" />
          <button className="btn">Search</button>
        </form>
        {!q && <div className="chips">{EXAMPLES.map(x => <button key={x} type="button" className="tag" style={{ cursor: 'pointer' }} onClick={() => go(x)}>{x}</button>)}</div>}
        {!q && <ol className="how">{STEPS.map(s => <li key={s}>{s}</li>)}</ol>}
      </header>
      {q ? <Results q={q} /> : <Landing />}
    </>
  )
}

function Landing() {
  const home = useQuery({ queryKey: ['home'], queryFn: () => api.home() })
  return (
    <Show q={home}>
      {h => (
        <>
          <section className="stats" aria-label="Library in numbers">
            <div className="stat"><span className="num">{h.questions.toLocaleString('en')}</span><span className="label">questions with their answers</span></div>
            <div className="stat"><span className="num">{h.surveys.toLocaleString('en')}</span><span className="label">surveys</span></div>
            <div className="stat"><span className="num">{h.sources}</span><span className="label">public sources</span></div>
          </section>

          <section className="section">
            <span className="eyebrow">Browse by topic</span>
            <div className="chips section-gap">{h.topics.map(t => <Link key={t} to="/" search={{ q: t.toLowerCase() }} className="tag">{t}</Link>)}</div>
          </section>

          <section className="section grid-3">
            {WAYS.map(w => (
              <Link key={w.to} to={w.to} className="card link">
                <span className="card-title">{w.title}</span>
                <span className="muted small">{w.text}</span>
                <span className="small arrow">Start</span>
              </Link>
            ))}
          </section>
        </>
      )}
    </Show>
  )
}

const ORDER: DataLevel[] = ['rows', 'counts', 'none']
const WHAT: Record<DataLevel, string> = {
  rows: 'Questions and every answer. Download for credits.',
  counts: 'Questions and how many people gave each answer.',
  none: 'The questions only.',
}

function SurveyCard({ s }: { s: SurveySummary }) {
  return (
    <Link to="/surveys/$id" params={{ id: s.id }} className="card link">
      <LevelTag level={s.dataLevel} />
      <span className="card-title clamp">{s.title}</span>
      <span className="muted small">{WHAT[s.dataLevel]}</span>
      <span className="meta">{sourceName(s)} · {years(s)} · {s.nRespondents?.toLocaleString('en') ?? '?'} people</span>
    </Link>
  )
}

// Surveys first, the ones with data on top; then the questions to reuse, each with "+ Add".
function Results({ q }: { q: string }) {
  const result = useQuery({ queryKey: ['search', q], queryFn: () => api.search({ q, tab: 'questions', page: 1 }) })
  const [allSurveys, setAllSurveys] = useState(false)
  return (
    <Show q={result}>
      {r => {
        const surveys = [...r.surveys].sort((a, b) => ORDER.indexOf(a.dataLevel) - ORDER.indexOf(b.dataLevel))
        const questions = r.groups.flatMap(g => g.questions)
        return (
          <>
            <section>
              <div className="section-head">
                <h2>Surveys <em>· {surveys.length}</em></h2>
                {!surveys.some(s => s.dataLevel === 'rows') && <span className="muted small">No survey with data yet. Build your own from the questions below.</span>}
              </div>
              <div className="grid-3">{(allSurveys ? surveys : surveys.slice(0, 3)).map(s => <SurveyCard key={s.id} s={s} />)}</div>
              {surveys.length > 3 && !allSurveys && <button className="btn ghost sm section-gap" onClick={() => setAllSurveys(true)}>Show all {surveys.length}</button>}
            </section>

            <div className="split section">
              <section>
                <div className="section-head">
                  <h2>Questions <em>· {r.total}</em></h2>
                  <span className="muted small">Add the ones you like to your survey.</span>
                </div>
                <div className="rows">
                  {questions.map(x => (
                    <div key={x.id} className="qrow">
                      <QuestionLink q={x} />
                      <AddToSurvey questionIds={[x.id]} searchText={q} />
                      <span className="side">{sourceName(x.survey)} · {years(x.survey)} · {KIND_LABEL[x.kind]}</span>
                    </div>
                  ))}
                </div>
              </section>
              <aside className="stack filters" aria-label="Filters">
                {Object.entries(r.facets).map(([facet, values]) => (
                  <div key={facet}>
                    <span className="eyebrow">{{ source: 'Source', kind: 'Answer type', dataLevel: 'Data' }[facet]}</span>
                    <ul className="list section-gap">
                      {values.map(v => (
                        <li key={v.value} className="row">
                          <span>{facet === 'dataLevel' ? LEVEL[v.value as DataLevel] : facet === 'kind' ? KIND_LABEL[v.value as Kind] : sourceName({ source: v.value } as SurveySummary)}</span>
                          <span className="muted">{v.count}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </aside>
            </div>
          </>
        )
      }}
    </Show>
  )
}
