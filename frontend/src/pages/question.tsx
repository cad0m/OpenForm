import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { QuestionPage as Page, QuestionRef } from '@contract/api'
import { api } from '../api'
import { AccessBlock, AddToSurvey, AnswerFormat, Bars, KIND_LABEL, LevelTag, QuestionLink, Show, sourceName, SurveyLink, SurveyMeta, years } from './common'

const route = getRouteApi('/questions/$')
const wide = matchMedia('(min-width: 641px)').matches // folded blocks start closed on phones

// Same wording first, then similar by score; one list, at most 10, each question once.
function otherVersions(p: Page): { q: QuestionRef; tag: string }[] {
  const seen = new Set([p.question.id])
  const all = [
    ...p.sameWording.map(q => ({ q, tag: 'same wording' })),
    ...[...p.similar].sort((a, b) => b.score - a.score)
      .map(s => ({ q: s.question, tag: s.status === 'verified' ? 'verified' : `${Math.round(s.score * 100)}% similar` })),
  ]
  return all.filter(x => !seen.has(x.q.id) && seen.add(x.q.id)).slice(0, 10)
}

// A question to reuse: the question and its answer format first, then other versions, then how people answered.
export function QuestionPage() {
  const id = route.useParams()._splat ?? ''
  const page = useQuery({ queryKey: ['question', id], queryFn: () => api.getQuestion(id) })
  const [group, setGroup] = useState(0)
  return (
    <Show q={page}>
      {p => {
        const d = p.distributions[Math.min(group, p.distributions.length - 1)]
        const versions = otherVersions(p)
        return (
          <>
            <header className="page-head">
              <span className="eyebrow">Question from {sourceName(p.survey)} · {years(p.survey)}</span>
              <h1>{p.question.item ? `…${p.question.item}?` : p.question.text}</h1>
              {p.question.stem && <p className="lede small">{p.question.stem}</p>}
              <div className="row"><LevelTag level={p.survey.dataLevel} /><span className="tag">{KIND_LABEL[p.question.kind]}</span></div>
              <div className="actions"><AddToSurvey questionIds={[p.question.id]} surveyTitle={p.survey.title} label="Add to my survey" primary /></div>
            </header>

            <div className="split">
              <div className="stack">
                <section className="card stack">
                  <span className="eyebrow">How it is asked</span>
                  <AnswerFormat kind={p.question.kind} options={p.options} />
                  {p.options.some(o => o.missing) && (
                    <p className="muted small">Not read out: {p.options.filter(o => o.missing).map(o => o.label).join(', ')}</p>
                  )}
                </section>

                {versions.length > 0 && (
                  <section className="section">
                    <span className="eyebrow">Other versions · {versions.length}</span>
                    <div className="rows section-gap">
                      {versions.map(({ q, tag }) => (
                        <div key={q.id} className="qrow">
                          <QuestionLink q={q} />
                          <AddToSurvey questionIds={[q.id]} surveyTitle={p.survey.title} />
                          <span className="side">{sourceName(q.survey)} · {years(q.survey)} <span className={`tag ${tag === 'verified' ? 'ok' : ''}`}>{tag}</span></span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              <aside className="stack">
                <details className="card fold" open={wide}>
                  <summary className="eyebrow">How people answered</summary>
                  <div className="stack section-gap">
                    {d && p.distributions.length > 1 && (
                      <label className="field">
                        <span className="sr-only">Group</span>
                        <select value={group} onChange={e => setGroup(Number(e.target.value))}>
                          {p.distributions.map((x, i) => <option key={x.by + x.group} value={i}>{x.by === 'all' ? 'All respondents' : `Country: ${x.group}`}</option>)}
                        </select>
                      </label>
                    )}
                    {d ? <Bars d={d} options={p.options} /> : <p className="muted">No answer counts for this question.</p>}
                  </div>
                </details>
                <div className="card stack">
                  <span className="eyebrow">From the survey</span>
                  <SurveyLink s={p.survey} />
                  <SurveyMeta s={p.survey} />
                </div>
                <AccessBlock access={p.access} surveyId={p.survey.id} />
              </aside>
            </div>
          </>
        )
      }}
    </Show>
  )
}
