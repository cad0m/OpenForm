import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { api } from '../api'
import { Failed, PageHead, Show } from './common'

export const STEPS = ['Name your topic', 'Pick questions', 'Create the Google Form', 'Get answers']

export function FormsPage() {
  const navigate = useNavigate()
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms() })
  const create = useMutation({
    mutationFn: (title: string) => api.createForm(title),
    // The topic seeds the question suggestions in the builder.
    onSuccess: (f, title) => navigate({ to: '/forms/$id', params: { id: f.id }, search: { q: title } }),
  })
  return (
    <>
      <PageHead eyebrow="Build a survey" title={<>Build your survey <em>from tested questions.</em></>}
        lede="Name your topic. OpenForm suggests questions from real surveys; you pick and order them, then send them as a Google Form." />

      <form className="prompt" onSubmit={e => { e.preventDefault(); create.mutate(String(new FormData(e.currentTarget).get('title') ?? '')) }}>
        <label htmlFor="title" className="sr-only">Survey topic</label>
        <input id="title" name="title" placeholder="Your topic, e.g. Exam stress and sleep" required />
        <button className="btn">Start</button>
      </form>
      {create.isError && <Failed error={create.error} signInTo="build a survey" />}
      <ol className="steps section-gap">{STEPS.map((s, i) => <li key={s} className={i === 0 ? 'now' : ''}>{s}</li>)}</ol>

      <section className="section">
        <span className="eyebrow">Your surveys</span>
        <Show q={forms} signInTo="build a survey">
          {list => list.length === 0 ? <p className="muted section-gap">No surveys yet. Name a topic to start.</p> : (
            <div className="rows">
              {list.map(f => (
                <Link key={f.id} to="/forms/$id" params={{ id: f.id }}>
                  <span>{f.title}</span>
                  <span className="go">→</span>
                  <span className="side">
                    <span className={`tag ${f.status === 'published' ? 'ok' : ''}`}><span className="dot" />{f.status}</span>
                    <span>{f.nQuestions} questions</span>
                    <span>respondents: {f.requestStatus}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Show>
      </section>
    </>
  )
}
