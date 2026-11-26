import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { QuestionRef } from '@contract/api'
import { api } from '../api'
import { AddToSurvey, LevelTag, PageHead, QuestionLink, Show, SurveyLink, SurveyMeta } from './common'

const route = getRouteApi('/compare')

export function ComparePage() {
  const { a, b } = route.useSearch()
  const navigate = route.useNavigate()
  return (
    <>
      <PageHead eyebrow="Compare" title={<>Two surveys, <em>side by side.</em></>} lede="See which questions they share, which only one asks, and how their samples differ." />
      <div className="grid-2">
        <Picker label="Survey A" value={a} onPick={id => navigate({ search: { a: id, b } })} />
        <Picker label="Survey B" value={b} onPick={id => navigate({ search: { a, b: id } })} />
      </div>
      <div className="section">{a && b ? <Result a={a} b={b} /> : <p className="muted">Pick two surveys.</p>}</div>
    </>
  )
}

// Search surveys by topic and pick one; the choice lives in the URL (?a=&b=).
function Picker({ label, value, onPick }: { label: string; value: string; onPick: (id: string) => void }) {
  const [q, setQ] = useState('')
  const found = useQuery({ queryKey: ['search', q, 'surveys'], enabled: !!q, queryFn: () => api.search({ q, tab: 'surveys', page: 1 }) })
  return (
    <div className="card stack">
      <span className="eyebrow">{label}</span>
      {value ? (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="mono">{value}</span>
          <button className="btn ghost sm" onClick={() => onPick('')}>Change</button>
        </div>
      ) : (
        <>
          <form className="prompt" role="search" onSubmit={e => { e.preventDefault(); setQ(String(new FormData(e.currentTarget).get('q') ?? '')) }}>
            <label className="sr-only" htmlFor={label}>Find a survey</label>
            <input id={label} name="q" placeholder="Find a survey by topic" autoComplete="off" />
            <button className="btn sm">Find</button>
          </form>
          {q && (
            <Show q={found}>
              {r => r.surveys.length ? (
                <ul className="list">
                  {r.surveys.map(s => (
                    <li key={s.id} className="row" style={{ justifyContent: 'space-between' }}>
                      <span>{s.title}</span>
                      <button className="btn ghost sm" onClick={() => onPick(s.id)}>Pick</button>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted small">No match. Try a shorter topic.</p>}
            </Show>
          )}
        </>
      )}
    </div>
  )
}

function Only({ title, items, survey }: { title: string; items: QuestionRef[]; survey: string }) {
  return (
    <section className="card stack">
      <span className="eyebrow">{title} · {items.length}</span>
      {items.length ? (
        <ul className="list">
          {items.map(x => <li key={x.id}><QuestionLink q={x} /><AddToSurvey questionIds={[x.id]} surveyTitle={survey} /></li>)}
        </ul>
      ) : <p className="muted small">None.</p>}
    </section>
  )
}

function Result({ a, b }: { a: string; b: string }) {
  const page = useQuery({ queryKey: ['compare', a, b], queryFn: () => api.compare(a, b) })
  return (
    <Show q={page}>
      {p => (
        <div className="stack" style={{ gap: '1.5rem' }}>
          <div className="grid-2">
            {([['A', p.a], ['B', p.b]] as const).map(([k, s]) => (
              <div key={k} className="card stack">
                <div className="row" style={{ justifyContent: 'space-between' }}><span className="eyebrow">Survey {k}</span><LevelTag level={s.dataLevel} /></div>
                <SurveyLink s={s} />
                <SurveyMeta s={s} />
              </div>
            ))}
          </div>
          <section className="stack">
            <span className="eyebrow">Shared questions · {p.shared.length}</span>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>In A</th><th>In B</th><th>Link</th></tr></thead>
                <tbody>
                  {p.shared.map(s => (
                    <tr key={s.a.id + s.b.id}>
                      <td className="stack"><QuestionLink q={s.a} /><AddToSurvey questionIds={[s.a.id]} surveyTitle={p.a.title} /></td>
                      <td className="stack"><QuestionLink q={s.b} /><AddToSurvey questionIds={[s.b.id]} surveyTitle={p.b.title} /></td>
                      <td><span className="tag">{s.link === 'same_wording' ? 'same wording' : 'similar'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="grid-2">
            <Only title="Only in A" items={p.onlyA} survey={p.a.title} />
            <Only title="Only in B" items={p.onlyB} survey={p.b.title} />
          </div>
        </div>
      )}
    </Show>
  )
}
