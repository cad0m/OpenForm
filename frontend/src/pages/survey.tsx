import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { api } from '../api'
import { AccessBlock, AddToSurvey, KIND_LABEL, LevelTag, QuestionLink, Show, sourceName, years } from './common'

const route = getRouteApi('/surveys/$id')

export function SurveyPage() {
  const { id } = route.useParams()
  const page = useQuery({ queryKey: ['survey', id], queryFn: () => api.getSurvey(id) })
  return (
    <Show q={page}>
      {p => (
        <>
          <header className="page-head">
            <span className="eyebrow">Survey from {sourceName(p.survey)}</span>
            <h1 style={{ fontSize: 'clamp(2rem, 1.6rem + 2vw, 3.5rem)' }}>{p.survey.title}</h1>
            <p className="lede">{p.abstract ?? 'No description.'}</p>
            <div className="row"><LevelTag level={p.survey.dataLevel} />{p.keywords.map(k => <Link key={k} to="/" search={{ q: k }} className="tag">{k}</Link>)}</div>
          </header>

          <section className="stats" aria-label="Survey facts">
            <div className="stat"><span className="num">{p.survey.nRespondents?.toLocaleString('en') ?? '?'}</span><span className="label">people answered</span></div>
            <div className="stat"><span className="num">{years(p.survey)}</span><span className="label">fieldwork</span></div>
            <div className="stat"><span className="num">{p.survey.country ?? 'Multi'}</span><span className="label">{p.survey.country ? 'country' : 'countries'}</span></div>
            <div className="stat"><span className="num">{p.sections.reduce((n, s) => n + s.questions.length, 0)}</span><span className="label">questions shown</span></div>
          </section>

          <div className="split section">
            <div className="stack">
              {p.sections.map(s => (
                <section key={s.name} className="card stack">
                  <div className="section-head" style={{ marginBottom: 0 }}>
                    <span className="eyebrow">{s.name} · {s.questions.length}</span>
                    <AddToSurvey questionIds={s.questions.map(x => x.id)} surveyTitle={p.survey.title} label="Add all" />
                  </div>
                  <div className="rows">
                    {s.questions.map(x => (
                      <div key={x.id} className="qrow">
                        <QuestionLink q={x} />
                        <AddToSurvey questionIds={[x.id]} surveyTitle={p.survey.title} />
                        <span className="side">{KIND_LABEL[x.kind]}</span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            <aside className="stack">
              <AccessBlock access={p.access} surveyId={p.survey.id} />
              <div className="card soft stack">
                <span className="eyebrow">Licence</span>
                <p className="small">{p.survey.licence ?? 'See the original source.'}</p>
                {p.survey.sourceUrl && <a className="small" href={p.survey.sourceUrl}>{p.survey.sourceUrl}</a>}
                <Link to="/compare" search={{ a: p.survey.id, b: '' }} className="btn ghost sm"><span className="arrow">Compare with another survey</span></Link>
              </div>
            </aside>
          </div>
        </>
      )}
    </Show>
  )
}
