import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { ComparePage as Comparison, Kind, Option, QuestionRef, SurveySummary } from '@contract/api'
import { api } from '../api'
import { AddToSurvey, Failed, KIND_LABEL, LevelTag, PageHead, QuestionLink, Show, SurveyLink, SurveyMeta } from './common'
import './compare.css'

const route = getRouteApi('/compare')

export function ComparePage() {
  const { a, b } = route.useSearch()
  const navigate = route.useNavigate()
  const page = useQuery({ queryKey: ['compare', a, b], enabled: !!a && !!b, queryFn: () => api.compare(a, b) })
  // null: the comparison failed, so the slot can only show the id.
  const known = (s?: SurveySummary) => (page.isError ? null : s)
  return (
    <div className="pg-compare">
      <PageHead eyebrow="Compare" title={<>Two surveys, <em>side by side.</em></>} lede="See which questions they share, which only one asks, and how their samples differ." />
      <div className="grid-2">
        <Slot side="A" id={a} other={b} survey={known(page.data?.a)} onPick={id => navigate({ search: { a: id, b } })} />
        <Slot side="B" id={b} other={a} survey={known(page.data?.b)} onPick={id => navigate({ search: { a, b: id } })} />
      </div>
      {a && b ? (
        <div className="section"><Show q={page}>{p => <Result p={p} />}</Show></div>
      ) : (
        <p className="card soft muted section cmp-empty">
          {a || b ? `Now pick survey ${a ? 'B' : 'A'} to see what the two share.` : 'Pick two surveys to see which questions they share and which only one asks.'}
        </p>
      )}
    </div>
  )
}

function Slot({ side, id, other, survey, onPick }: {
  side: 'A' | 'B'; id: string; other: string; survey: SurveySummary | null | undefined; onPick: (id: string) => void
}) {
  // With both picked the comparison brings the summaries; with one, fetch it to show its title.
  const own = useQuery({ queryKey: ['survey', id], enabled: !!id && !other, queryFn: () => api.getSurvey(id) })
  const s = survey ?? own.data?.survey
  const head = `slot-${side}`
  return (
    <section className="card stack cmp-slot" aria-labelledby={head}>
      <div className="row cmp-slot-head">
        <span className="cmp-badge" aria-hidden="true">{side}</span>
        <h2 id={head} className="eyebrow">Survey {side}</h2>
        {id && <button className="btn ghost sm" onClick={() => onPick('')} aria-label={`Change survey ${side}`}>Change</button>}
      </div>
      {!id ? <Picker side={side} other={other} onPick={onPick} />
        : s ? (
          <div className="stack cmp-picked">
            <p className="card-title"><SurveyLink s={s} /></p>
            <LevelTag level={s.dataLevel} />
            <SurveyMeta s={s} />
          </div>
        )
        : own.isError ? <Failed error={own.error} />
        : survey === null ? <p className="muted">{id}</p>
        : <div className="loading" aria-label="Loading"><span /><span /></div>}
    </section>
  )
}

// Search surveys by topic and pick one; the choice lives in the URL (?a=&b=).
function Picker({ side, other, onPick }: { side: 'A' | 'B'; other: string; onPick: (id: string) => void }) {
  const [q, setQ] = useState('')
  const input = useId()
  const found = useQuery({ queryKey: ['search', q, 'surveys'], enabled: !!q, queryFn: () => api.search({ q, tab: 'surveys', page: 1 }) })
  return (
    <div className="stack">
      <form className="prompt" role="search" onSubmit={e => { e.preventDefault(); setQ(String(new FormData(e.currentTarget).get('q') ?? '').trim()) }}>
        <label className="sr-only" htmlFor={input}>Find survey {side}</label>
        <input id={input} name="q" type="search" placeholder="Search by topic, e.g. trust" autoComplete="off" />
        <button className="btn sm">Find</button>
      </form>
      {q && (
        <Show q={found}>
          {r => r.surveys.length ? (
            <ul className="list" aria-label={`Surveys about ${q}`}>
              {r.surveys.map(s => (
                <li key={s.id} className="cmp-hit">
                  <div className="stack cmp-picked">
                    <span className="card-title">{s.title}</span>
                    <SurveyMeta s={s} />
                  </div>
                  {s.id === other
                    ? <span className="tag">Already survey {side === 'A' ? 'B' : 'A'}</span>
                    : <button className="btn ghost sm" onClick={() => onPick(s.id)} aria-label={`Pick ${s.title} as survey ${side}`}>Pick</button>}
                </li>
              ))}
            </ul>
          ) : <p className="muted small">No match. Try a shorter topic.</p>}
        </Show>
      )}
    </div>
  )
}

function Result({ p }: { p: Comparison }) {
  return (
    <div className="stack cmp-result">
      <div className="stats">
        <div className="stat"><span className="num">{p.shared.length}</span><span className="label">Shared questions</span></div>
        <div className="stat"><span className="num">{p.onlyA.length}</span><span className="label">Only in A</span></div>
        <div className="stat"><span className="num">{p.onlyB.length}</span><span className="label">Only in B</span></div>
      </div>
      <section className="section" aria-labelledby="cmp-shared">
        <div className="section-head"><h2 id="cmp-shared">Questions <em>they share</em></h2></div>
        {p.shared.length ? (
          <ul className="cmp-pairs">{p.shared.map(s => <Pair key={s.a.id + s.b.id} s={s} a={p.a} b={p.b} />)}</ul>
        ) : <p className="card soft muted">These surveys share no questions.</p>}
      </section>
      <div className="section grid-2">
        <Only side="A" other="B" items={p.onlyA} survey={p.a} />
        <Only side="B" other="A" items={p.onlyB} survey={p.b} />
      </div>
    </div>
  )
}

const scaleKey = (o: Option[]) => o.filter(x => !x.missing).map(x => `${x.code}=${x.label}`).join('|')

function Pair({ s, a, b }: { s: Comparison['shared'][number]; a: SurveySummary; b: SurveySummary }) {
  const sameWording = s.link === 'same_wording'
  const sameScale = scaleKey(s.optionsA) === scaleKey(s.optionsB)
  const sides = [['A', s.a, s.optionsA, a.title], ['B', s.b, s.optionsB, b.title]] as const
  return (
    <li className="card stack">
      <span className={sameWording ? 'tag ok' : 'tag'}>{sameWording ? 'Same wording' : 'Similar wording'}</span>
      {sameWording ? (
        <div className="qrow"><QuestionLink q={s.a} /><AddToSurvey questionIds={[s.a.id]} surveyTitle={a.title} /></div>
      ) : (
        <div className="cmp-sides">
          {sides.map(([k, q, , title]) => (
            <div key={k} className="stack cmp-side">
              <span className="eyebrow">In {k}</span>
              <QuestionLink q={q} />
              <AddToSurvey questionIds={[q.id]} surveyTitle={title} />
            </div>
          ))}
        </div>
      )}
      <div className="cmp-scales">
        {sameScale ? (
          <div className="stack cmp-side"><span className="eyebrow">Answers · same in both</span><Scale options={s.optionsA} kind={s.a.kind} /></div>
        ) : (
          <div className="cmp-sides">
            {sides.map(([k, q, options]) => (
              <div key={k} className="stack cmp-side"><span className="eyebrow">Answers in {k}</span><Scale options={options} kind={q.kind} /></div>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

// The answer choices a respondent sees, in order; missing codes (refusal, don't know) are left out.
function Scale({ options, kind }: { options: Option[]; kind: Kind }) {
  const shown = options.filter(o => !o.missing)
  if (!shown.length) return <p className="muted small">{KIND_LABEL[kind]} answer</p>
  return <ol className="cmp-scale">{shown.map(o => <li key={o.code}>{o.label}</li>)}</ol>
}

function Only({ side, other, items, survey }: { side: string; other: string; items: QuestionRef[]; survey: SurveySummary }) {
  return (
    <section className="stack" aria-labelledby={`cmp-only-${side}`}>
      <h2 id={`cmp-only-${side}`}>Only in <em>{side}</em></h2>
      {items.length ? (
        <div className="rows">
          {items.map(x => <div key={x.id}><QuestionLink q={x} /><AddToSurvey questionIds={[x.id]} surveyTitle={survey.title} /></div>)}
        </div>
      ) : <p className="card soft muted small">None. Every question in {side} has a match in {other}.</p>}
    </section>
  )
}
