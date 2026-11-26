import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import type { FormPage, QuestionRef } from '@contract/api'
import { api } from '../api'
import { Failed, KIND_LABEL, QuestionLink, Show, sourceName } from './common'
import { STEPS } from './forms'

const route = getRouteApi('/forms/$id')

// A draft is built here (pick and order questions, then create the Google Form); a published form shows its answers.
export function FormBuilderPage() {
  const { id } = route.useParams()
  const [stale, setStale] = useState(false)
  const page = useQuery({
    queryKey: ['form', id], queryFn: () => api.getForm(id),
    refetchInterval: q => (q.state.data?.form.publish.state === 'running' ? 1000 : false),
  })
  // The key restarts the draft's local list when fresh data arrives (e.g. a question added from another page).
  return (
    <>
      {stale && <p className="alert" role="status">This survey changed in another tab. It has been reloaded.</p>}
      <Show q={page} signInTo="build a survey">
        {p => (p.form.status === 'draft' ? <Draft key={page.dataUpdatedAt} p={p} onStale={() => setStale(true)} /> : <Published p={p} />)}
      </Show>
    </>
  )
}

function Head({ p, step }: { p: FormPage; step: number }) {
  return (
    <header className="page-head">
      <span className="eyebrow">Survey · {p.form.status}</span>
      <h1>{p.form.title}</h1>
      <ol className="steps">{STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{s}</li>)}</ol>
    </header>
  )
}

function Draft({ p, onStale }: { p: FormPage; onStale: () => void }) {
  const client = useQueryClient()
  const { q } = route.useSearch()
  const [items, setItems] = useState(p.questions)
  const [topic, setTopic] = useState(q || p.form.title)
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  const shareByDefault = me.data?.signedIn ? me.data.settings.shareAnswersByDefault : false
  const version = useRef(p.form.version) // the api refuses a save made from an out-of-date list
  const reload = (e: unknown) => {
    if ((e as { error?: string }).error !== 'conflict') return
    onStale()
    client.invalidateQueries({ queryKey: ['form', p.form.id] })
  }
  const save = useMutation({
    mutationFn: (next: QuestionRef[]) => api.setFormQuestions(p.form.id, next.map(x => x.id), version.current),
    onSuccess: r => { version.current = r.version },
    onError: reload,
  })
  // Adding goes through the append call, so a question added in another tab is never overwritten.
  const add = useMutation({
    mutationFn: (x: QuestionRef) => api.addFormQuestions(p.form.id, [x.id]),
    onSuccess: (r, x) => { version.current = r.version; if (r.added) setItems(list => [...list, x]) },
    onError: reload,
  })
  const change = (next: QuestionRef[]) => { setItems(next); save.mutate(next) }
  const move = (i: number, by: number) => { const next = [...items]; [next[i], next[i + by]] = [next[i + by], next[i]]; change(next) }
  const suggested = useQuery({ queryKey: ['search', topic], queryFn: () => api.search({ q: topic, tab: 'questions', page: 1 }) })
  const google = useMutation({
    mutationFn: (publishToLibrary: boolean) => api.createGoogleForm(p.form.id, publishToLibrary),
    onSuccess: () => client.invalidateQueries({ queryKey: ['form', p.form.id] }),
  })
  return (
    <>
      <Head p={p} step={1} />
      <div className="split">
        <section className="stack">
          <span className="eyebrow">Your survey · {items.length} question{items.length === 1 ? '' : 's'}</span>
          {items.length === 0 ? (
            <p className="card soft">No questions yet. Add them from the suggestions.</p>
          ) : (
            <div className="rows numbered">
              {items.map((x, i) => (
                <div key={x.id}>
                  <span className="n">{i + 1}</span>
                  <div className="stack" style={{ gap: '0.5rem' }}>
                    <QuestionLink q={x} />
                    <span className="side">{sourceName(x.survey)} · {KIND_LABEL[x.kind]}</span>
                    <span className="row">
                      <button className="btn ghost sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                      <button className="btn ghost sm" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                      <button className="btn ghost sm" onClick={() => change(items.filter(y => y.id !== x.id))}>Remove</button>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {items.length >= 60 && <p className="muted small">Survey limit reached (60).</p>}
          {save.isError && <Failed error={save.error} />}
          {add.isError && <Failed error={add.error} />}
        </section>

        <aside className="stack">
          <span className="eyebrow">Suggested questions</span>
          <form className="prompt" role="search" onSubmit={e => { e.preventDefault(); setTopic(String(new FormData(e.currentTarget).get('topic') ?? '')) }}>
            <label htmlFor="topic" className="sr-only">Topic</label>
            <input id="topic" name="topic" defaultValue={topic} placeholder="Search a topic" />
            <button className="btn sm">Find</button>
          </form>
          <Show q={suggested}>
            {r => (
              <div className="rows">
                {r.groups.flatMap(g => g.questions).map(x => {
                  const added = items.some(y => y.id === x.id)
                  return (
                    <div key={x.id} className="qrow">
                      <QuestionLink q={x} />
                      <button className={added ? 'btn sm added' : 'btn ghost sm'} disabled={added || add.isPending || items.length >= 60} onClick={() => add.mutate(x)}>{added ? '✓ Added' : '+ Add'}</button>
                      <span className="side">{sourceName(x.survey)} · {KIND_LABEL[x.kind]}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </Show>
        </aside>
      </div>

      <form className="card stack section" onSubmit={e => { e.preventDefault(); google.mutate(new FormData(e.currentTarget).get('library') === 'on') }}>
        <span className="eyebrow">Next · create the Google Form</span>
        <p className="muted small">OpenForm creates the form with these questions, a consent notice and an attention check, and adds you as an editor.</p>
        <label className="check"><input key={String(shareByDefault)} type="checkbox" name="library" defaultChecked={shareByDefault} /> Let consented answers join the library</label>
        <div><button className="btn accent" disabled={items.length === 0 || google.isPending}>Create Google Form</button></div>
        {google.isError && <Failed error={google.error} />}
      </form>
    </>
  )
}

function Published({ p }: { p: FormPage }) {
  const { form, questions, responses } = p
  const client = useQueryClient()
  const publish = useMutation({ mutationFn: () => api.publishForm(form.id), onSuccess: () => client.invalidateQueries({ queryKey: ['form', form.id] }) })
  const state = form.publish.state
  return (
    <>
      <Head p={p} step={form.requestStatus === 'none' ? 2 : 3} />
      <section className="stats">
        <div className="stat"><span className="num">{form.nPaid} / {form.nWanted}</span><span className="label">answers paid</span></div>
        <div className="stat"><span className="num">{form.creditsEach}</span><span className="label">credits per answer</span></div>
        <div className="stat"><span className="num">{responses.length}</span><span className="label">answers received</span></div>
      </section>

      <div className="split section">
        <div className="stack">
          <span className="eyebrow">Questions · {questions.length}</span>
          <div className="rows numbered">
            {questions.map((q, i) => (
              <div key={q.id}><span className="n">{i + 1}</span><QuestionLink q={q} /><span className="side">{q.survey.title}</span></div>
            ))}
          </div>

          <section className="section stack">
            <span className="eyebrow">Answers · {responses.length}</span>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Answer</th><th>Submitted</th><th className="right">Quality</th><th className="right">Paid</th><th>Consent</th></tr></thead>
                <tbody>
                  {responses.map(r => (
                    <tr key={r.id}>
                      <td>{r.id}</td><td className="muted">{new Date(r.submittedAt).toLocaleDateString('en-GB')}</td>
                      <td className="right">{Math.round(r.qualityRules * 100)}%</td>
                      <td className="right">{r.credited ? <span className="plus">{r.credited}</span> : <span className="muted">0</span>}</td>
                      <td>{r.consented ? <span className="tag ok">yes</span> : <span className="tag">no</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {state === 'done' && form.surveyId ? (
              <div><Link to="/surveys/$id" params={{ id: form.surveyId }} className="btn accent"><span className="arrow">Open the survey in the library</span></Link></div>
            ) : (
              <div className="row">
                <button className="btn ghost" disabled={state !== 'ready' || publish.isPending} onClick={() => publish.mutate()}>
                  {state === 'running' ? 'Adding the answers…' : 'Add the answers to the library'}
                </button>
                {form.publish.reason && <span className="muted small">{form.publish.reason}</span>}
              </div>
            )}
            {publish.isError && <Failed error={publish.error} />}
          </section>
        </div>

        <aside className="stack">
          <div className="card stack">
            <span className="eyebrow">Google Form</span>
            <p className="small muted">Share this link with respondents.</p>
            <p className="small warn-text">Editing questions in Google Forms stops the answers joining the library.</p>
            {form.responderUrl && <a className="btn accent" href={form.responderUrl}><span className="arrow">Open the form</span></a>}
          </div>
          <div className="night stack">
            <span className="eyebrow">Respondents</span>
            <p>Request {form.requestStatus} · {form.nPaid} of {form.nWanted} paid</p>
            <Link to="/forms/$id/request" params={{ id: form.id }} className="btn sm"><span className="arrow">Request or close</span></Link>
          </div>
        </aside>
      </div>
    </>
  )
}
