import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { motion, MotionConfig, Reorder, useDragControls, useInView } from 'motion/react'
import type { FormPage, FormStatus, Kind, QuestionRef } from '@contract/api'
import { api } from '../api'
import { CountUp, Failed, KIND_LABEL, LIMIT, QuestionLink, Response, Ring, Show, sourceName } from './common'
import { STEPS } from './forms'
import { EASE } from './landing-motion'
import './form-builder.css'

const route = getRouteApi('/forms/$id')
const STATUS: Record<FormStatus, string> = { draft: 'Draft', published: 'Live', closed: 'Closed' }
const rise = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: EASE } }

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
    <MotionConfig reducedMotion="user">
      <div className="pg-builder">
        <Link to="/forms" className="back">← Your surveys</Link>
        {stale && <p className="alert b-stale" role="status">This survey changed in another tab, so it was reloaded.</p>}
        <Show q={page} signInTo="build a survey">
          {p => (p.form.status === 'draft' ? <Draft key={page.dataUpdatedAt} p={p} onStale={() => setStale(true)} /> : <Published p={p} />)}
        </Show>
      </div>
    </MotionConfig>
  )
}

function Head({ p, step }: { p: FormPage; step: number }) {
  return (
    <motion.header className="b-head" {...rise}>
      <span className={`b-stamp ${p.form.status}`}>{STATUS[p.form.status]}</span>
      <h1>{p.form.title}</h1>
      <ol className="b-steps" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? 'done' : i === step ? 'now' : undefined} aria-current={i === step ? 'step' : undefined}>
            <span className="b-mark" aria-hidden>{i < step ? '✓' : i + 1}</span><span>{s}</span>
          </li>
        ))}
      </ol>
    </motion.header>
  )
}

const Meta = ({ q, own }: { q: QuestionRef; own: boolean }) => (
  <span className="b-meta">{own ? <span className="b-own-tag">Written by you</span> : sourceName(q.survey)}<span aria-hidden>·</span>{KIND_LABEL[q.kind]}</span>
)

// A question as printed: its words, where it comes from, and its answer space (loaded once it is near the screen).
function Printed({ q, own }: { q: QuestionRef; own: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useInView(ref, { once: true, margin: '200px' })
  const page = useQuery({ queryKey: ['question', q.id], queryFn: () => api.getQuestion(q.id), enabled: near && !own })
  return (
    <div ref={ref} className="b-q">
      <QuestionLink q={q} />
      <Meta q={q} own={own} />
      {!own && (page.data ? <Response kind={q.kind} options={page.data.options} top={null} compact /> : <div className="b-wait" />)}
    </div>
  )
}

// One question of the draft: drag it by its grip (or use the arrows), remove it with ×.
function Item({ q, i, n, own, fresh, onMove, onRemove, onDrop }: {
  q: QuestionRef; i: number; n: number; own: boolean; fresh: boolean; onMove: (by: number) => void; onRemove: () => void; onDrop: () => void
}) {
  const drag = useDragControls()
  return (
    <Reorder.Item value={q} as="li" className={fresh ? 'b-item fresh' : 'b-item'} dragListener={false} dragControls={drag} onDragEnd={onDrop}
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}
      whileDrag={{ scale: 1.015, boxShadow: '0 24px 40px -20px rgb(43 48 46 / 40%)' }}>
      <button type="button" className="b-grip" aria-hidden tabIndex={-1} onPointerDown={e => drag.start(e)}>⠿</button>
      <span className="b-n">{i + 1}</span>
      <Printed q={q} own={own} />
      <div className="b-tools">
        <button className="b-icon" disabled={i === 0} onClick={() => onMove(-1)} aria-label={`Move question ${i + 1} up`}>↑</button>
        <button className="b-icon" disabled={i === n - 1} onClick={() => onMove(1)} aria-label={`Move question ${i + 1} down`}>↓</button>
        <button className="b-icon remove" onClick={onRemove} aria-label={`Remove question ${i + 1}`}>×</button>
      </div>
    </Reorder.Item>
  )
}

function Draft({ p, onStale }: { p: FormPage; onStale: () => void }) {
  const client = useQueryClient()
  const navigate = route.useNavigate()
  const topic = route.useSearch().q || p.form.title // in the address, so it survives the remount on fresh data
  const [items, setItems] = useState(p.questions)
  const latest = useRef(items) // a drag ends after many re-orders; the save takes the list as it is then
  useEffect(() => { latest.current = items }, [items])
  const [said, setSaid] = useState('')
  const [fresh, setFresh] = useState<string | null>(null) // the question just added glows as it lands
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
    onSuccess: r => { version.current = r.version; client.invalidateQueries({ queryKey: ['forms'] }) }, // the top-bar count
    onError: reload,
  })
  // Adding goes through the append call, so a question added in another tab is never overwritten.
  const add = useMutation({
    mutationFn: (x: QuestionRef) => api.addFormQuestions(p.form.id, [x.id]),
    onSuccess: (r, x) => {
      version.current = r.version
      client.invalidateQueries({ queryKey: ['forms'] })
      if (r.added) { setItems(list => [...list, x]); setFresh(x.id); setSaid('Question added.') }
    },
    onError: reload,
  })
  const change = (next: QuestionRef[], message: string) => { setItems(next); setSaid(message); save.mutate(next) }
  const move = (i: number, by: number) => {
    const next = [...items]; [next[i], next[i + by]] = [next[i + by], next[i]]
    change(next, `Question moved to position ${i + by + 1}.`)
  }
  const suggested = useQuery({ queryKey: ['search', topic], queryFn: () => api.search({ q: topic, tab: 'questions', page: 1 }) })
  const google = useMutation({
    mutationFn: (publishToLibrary: boolean) => api.createGoogleForm(p.form.id, publishToLibrary),
    onSuccess: () => client.invalidateQueries({ queryKey: ['form', p.form.id] }),
  })
  const full = items.length >= LIMIT
  const own = (q: QuestionRef) => q.survey.id === p.form.id // own questions live in the form's own survey

  return (
    <>
      <Head p={p} step={1} />
      <div className="b-layout">
        <motion.section className="b-paper" aria-labelledby="b-list-h" {...rise}>
          <div className="b-paper-top">
            <h2 id="b-list-h">Your <em>questionnaire</em></h2>
            <span className="b-said" role="status">{save.isPending || add.isPending ? 'Saving…' : said}</span>
            <span className="b-count">{items.length} / {LIMIT}</span>
          </div>
          {items.length === 0 ? (
            <div className="b-empty">
              <span className="b-ghosts" aria-hidden><i /><i /><i /></span>
              <b>Your questions land here.</b>
              <p className="muted small">Add some from the suggestions on the right, or write your own. Then drag them into the order respondents will see.</p>
            </div>
          ) : (
            <Reorder.Group axis="y" values={items} onReorder={setItems} as="ol" className="b-items">
              {items.map((x, i) => (
                <Item key={x.id} q={x} i={i} n={items.length} own={own(x)} fresh={x.id === fresh} onMove={by => move(i, by)} onDrop={() => change(latest.current, 'Order saved.')}
                  onRemove={() => change(items.filter(y => y.id !== x.id), `Question ${i + 1} removed.`)} />
              ))}
            </Reorder.Group>
          )}
          {full && <p className="muted small">This survey is full ({LIMIT} questions). Remove one to add another.</p>}
          {save.isError && <Failed error={save.error} />}
          {add.isError && <Failed error={add.error} />}
          <OwnQuestion formId={p.form.id} disabled={full} onSaved={q => add.mutate(q)} />

        </motion.section>

        {/* the side stays in view: the next step on top, questions to add under it; nothing covers the paper */}
        <aside className="b-aside">
          <form className={items.length ? 'b-create' : 'b-create empty'} aria-labelledby="b-send-h"
            onSubmit={e => { e.preventDefault(); google.mutate(new FormData(e.currentTarget).get('library') === 'on') }}>
            <span className="eyebrow">Next step</span>
            <b id="b-send-h" className="b-create-count">
              {items.length ? <>{items.length} question{items.length === 1 ? '' : 's'}<span> · about {Math.max(1, Math.round((items.length * 15) / 60))} min to answer</span></> : 'Add a question to continue'}
            </b>
            <label className="b-share">
              <input key={String(shareByDefault)} type="checkbox" name="library" defaultChecked={shareByDefault} />
              <span>Share consented answers with the library</span>
            </label>
            <button className="btn b-go" disabled={items.length === 0 || google.isPending} aria-describedby="b-send-note">
              {google.isPending ? 'Creating…' : <span className="arrow">Create the Google Form</span>}
            </button>
            <p id="b-send-note" className="b-note">
              {items.length ? 'Made in your Google account, with a consent notice and an attention check. The questions are fixed after this.' : 'Pick questions on the left first.'}
            </p>
            {google.isError && <Failed error={google.error} />}
          </form>

          <section className="b-find" aria-labelledby="b-find-h">
          <h2 id="b-find-h">Add <em>questions</em></h2>
          <form className="b-search" role="search" onSubmit={e => { e.preventDefault(); navigate({ search: { q: String(new FormData(e.currentTarget).get('topic') ?? '') || undefined }, replace: true }) }}>
            <label htmlFor="topic" className="sr-only">Topic</label>
            <input id="topic" name="topic" type="search" defaultValue={topic} placeholder="Search a topic, e.g. sleep" />
            <button className="btn sm">Search</button>
          </form>
          <Show q={suggested}>
            {r => {
              const list = r.groups.flatMap(g => g.questions)
              if (list.length === 0) return <p className="muted small">No match. Try a shorter topic.</p>
              return (
                <ul className="b-suggest">
                  {list.map((x, i) => {
                    const added = items.some(y => y.id === x.id)
                    return (
                      <motion.li key={x.id} className={added ? 'added' : undefined} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE, delay: i * 0.04 }}>
                        <div className="b-slip" id={`b-s${i}`}><QuestionLink q={x} /><Meta q={x} own={false} /></div>
                        <button className={added ? 'b-add on' : 'b-add'} disabled={added || add.isPending || full}
                          onClick={() => add.mutate(x)} aria-describedby={`b-s${i}`}>{added ? '✓ Added' : '+ Add'}</button>
                      </motion.li>
                    )
                  })}
                </ul>
              )
            }}
          </Show>
          <p className="b-tip">Open a question to see its answer options and how people answered.</p>
          </section>
        </aside>
      </div>
    </>
  )
}

type OwnDraft = { text: string; kind: Kind; options: string[] }
const BLANK: OwnDraft = { text: '', kind: 'single', options: ['', ''] }
const KINDS = Object.keys(KIND_LABEL) as Kind[]

// The half-typed question lives in sessionStorage, so a data refresh (which remounts the draft) keeps it.
function OwnQuestion({ formId, disabled, onSaved }: { formId: string; disabled: boolean; onSaved: (q: QuestionRef) => void }) {
  const key = `ownDraft:${formId}`
  const [draft, setDraft] = useState<OwnDraft | null>(() => JSON.parse(sessionStorage.getItem(key) ?? 'null'))
  const [tried, setTried] = useState(false)
  const set = (d: OwnDraft | null) => {
    if (d) sessionStorage.setItem(key, JSON.stringify(d))
    else { sessionStorage.removeItem(key); setTried(false) }
    setDraft(d)
  }
  const save = useMutation({
    mutationFn: (q: OwnDraft) => api.saveOwnQuestion(formId, q),
    onSuccess: q => { set(null); onSaved(q) },
  })
  if (!draft) return <button className="b-write" disabled={disabled} onClick={() => set(BLANK)}>+ Write your own question</button>

  const choice = draft.kind === 'single' || draft.kind === 'multi'
  const labels = draft.options.map(o => o.trim())
  const problem = !draft.text.trim() ? 'Write the question first.'
    : choice && labels.some(o => !o) ? 'Fill in every option, or remove the empty ones.'
    : choice && new Set(labels).size !== labels.length ? 'Each option needs a different label.' : ''
  const option = (i: number, value: string | null) => set({
    ...draft, options: value === null ? draft.options.filter((_, j) => j !== i) : draft.options.map((o, j) => (j === i ? value : o)),
  })
  return (
    <motion.form className="b-own" aria-labelledby="b-own-h" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}
      onSubmit={e => {
        e.preventDefault()
        setTried(true)
        if (!problem) save.mutate({ text: draft.text.trim(), kind: draft.kind, options: choice ? labels : [] })
      }}>
      <h3 id="b-own-h">Your own question</h3>
      <div className="field">
        <label htmlFor="b-own-text">Question</label>
        <textarea id="b-own-text" autoFocus rows={2} maxLength={300} value={draft.text} aria-describedby="b-own-count"
          onChange={e => set({ ...draft, text: e.target.value })} placeholder="e.g. How many hours do you sleep before an exam?" />
        <span id="b-own-count" className="b-counter">{draft.text.length} / 300</span>
      </div>
      <fieldset>
        <legend>Answer type</legend>
        <div className="b-kinds">
          {KINDS.map(k => (
            <label key={k} className={draft.kind === k ? 'on' : undefined}><input type="radio" name="kind" checked={draft.kind === k} onChange={() => set({ ...draft, kind: k })} />{KIND_LABEL[k]}</label>
          ))}
        </div>
      </fieldset>
      {choice && (
        <fieldset>
          <legend>Answer options</legend>
          {draft.options.map((o, i) => (
            <div key={i} className="b-option">
              <i aria-hidden className={draft.kind} />
              <input value={o} maxLength={100} aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} onChange={e => option(i, e.target.value)} />
              <button type="button" className="b-icon remove" disabled={draft.options.length <= 2} onClick={() => option(i, null)} aria-label={`Remove option ${i + 1}`}>×</button>
            </div>
          ))}
          {draft.options.length < 20 && <button type="button" className="b-link" onClick={() => set({ ...draft, options: [...draft.options, ''] })}>+ Add an option</button>}
        </fieldset>
      )}
      {tried && problem && <p className="alert" role="alert">{problem}</p>}
      {save.isError && <Failed error={save.error} />}
      <div className="row">
        <button className="btn sm b-go" disabled={save.isPending}>{save.isPending ? 'Adding…' : 'Add to survey'}</button>
        <button type="button" className="btn ghost sm" onClick={() => set(null)}>Cancel</button>
      </div>
    </motion.form>
  )
}

function Published({ p }: { p: FormPage }) {
  const { form, questions, responses } = p
  return (
    <>
      <Head p={p} step={form.publish.state === 'done' ? 4 : 3} />
      <div className="b-layout published">
        <div className="b-main">
          <motion.section className="b-paper" aria-labelledby="b-answers-h" {...rise}>
            <div className="b-paper-top">
              <h2 id="b-answers-h">Answers <em>received</em></h2>
              <span className="b-count">{responses.length}</span>
            </div>
            {form.requestStatus !== 'none' && (
              <div className="b-stats" aria-label="Answers in numbers">
                <Ring share={form.nWanted ? form.nPaid / form.nWanted : 0}><b><CountUp value={form.nPaid} /></b><small>of {form.nWanted} paid</small></Ring>
                <div><b><CountUp value={responses.length} /></b><span>answers received</span></div>
                <div><b><CountUp value={responses.filter(r => r.consented).length} /></b><span>will join the library</span></div>
                <div><b><CountUp value={form.nPaid * form.creditsEach} /></b><span>credits paid out</span></div>
              </div>
            )}
            {responses.length === 0 ? (
              <div className="b-empty"><b>No answers yet.</b><p className="muted small">Send the form link, or request respondents.</p></div>
            ) : (
              <ol className="b-ledger">
                {responses.map((r, i) => (
                  <li key={r.id}>
                    <span className="b-n">{i + 1}</span>
                    <span className="b-date">{new Date(r.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                    <span className="b-quality" title="Quality check">
                      <span className="b-quality-bar"><i style={{ width: `${Math.round(r.qualityRules * 100)}%` }} /></span>
                      {Math.round(r.qualityRules * 100)}%
                    </span>
                    <span className={r.credited ? 'b-paid' : 'b-paid none'}>{r.credited ? `+${r.credited}` : '0'}</span>
                    <span className={r.consented ? 'b-consent yes' : 'b-consent'}>{r.consented ? 'Shares' : 'Private'}</span>
                  </li>
                ))}
              </ol>
            )}
          </motion.section>

          <motion.section className="b-paper" aria-labelledby="b-questions-h" {...rise}>
            <div className="b-paper-top">
              <h2 id="b-questions-h">The <em>questionnaire</em></h2>
              <span className="b-count">{questions.length}</span>
            </div>
            <ol className="b-items">
              {questions.map((q, i) => (
                <li key={q.id} className="b-item static">
                  <span className="b-n">{i + 1}</span>
                  <Printed q={q} own={q.survey.id === form.id} />
                </li>
              ))}
            </ol>
          </motion.section>
        </div>

        <aside className="b-side">
          <NextStep p={p} />
          <GoogleFormCard url={form.responderUrl} />
        </aside>
      </div>
    </>
  )
}

// Only the one thing to do now: get answers, then add them to the library, then open the result.
function NextStep({ p }: { p: FormPage }) {
  const { form } = p
  const client = useQueryClient()
  const publish = useMutation({ mutationFn: () => api.publishForm(form.id), onSuccess: () => client.invalidateQueries({ queryKey: ['form', form.id] }) })
  const state = form.publish.state

  if (state === 'done') {
    return (
      <div className="b-next">
        <span className="eyebrow">Done</span>
        <h2>In the <em>library</em></h2>
        <p className="muted small">The consented answers are now a survey other students can find and reuse.</p>
        {form.surveyId && <Link to="/surveys/$id" params={{ id: form.surveyId }} className="btn b-go"><span className="arrow">Open the survey</span></Link>}
      </div>
    )
  }
  if (form.requestStatus !== 'closed') {
    const open = form.requestStatus === 'open'
    return (
      <div className="b-next">
        <span className="eyebrow">Next step</span>
        <h2>{open ? <>Collecting <em>answers</em></> : <>Get <em>answers</em></>}</h2>
        {open ? (
          <>
            <div className="b-progress" aria-label="Paid answers"><motion.i initial={false} animate={{ width: `${(form.nPaid / (form.nWanted || 1)) * 100}%` }} transition={{ duration: 0.6, ease: EASE }} /></div>
            <p className="muted small">{form.nPaid} of {form.nWanted} paid answers so far, {form.creditsEach} credit{form.creditsEach === 1 ? '' : 's'} each.</p>
          </>
        ) : <p className="muted small">Send the form link yourself, or pay credits so other students answer it.</p>}
        <Link to="/forms/$id/request" params={{ id: form.id }} className={open ? 'btn ghost' : 'btn b-go'}>
          <span className="arrow">{open ? 'Manage the request' : 'Request respondents'}</span>
        </Link>
        <p className="b-note">When you have enough answers, close the request to add them to the library.</p>
      </div>
    )
  }
  return (
    <div className="b-next">
      <span className="eyebrow">Last step</span>
      <h2>Add the answers <em>to the library</em></h2>
      <p className="muted small">{form.publish.reason ?? 'The consented answers become a new survey that other students can find and reuse.'}</p>
      <button className="btn b-go" disabled={state !== 'ready' || publish.isPending} onClick={() => publish.mutate()}>
        {state === 'running' ? 'Adding the answers…' : 'Add answers to the library'}
      </button>
      {state === 'running' && <p className="b-note" role="status">This takes a minute. You can leave this page.</p>}
      {publish.isError && <Failed error={publish.error} />}
    </div>
  )
}

function GoogleFormCard({ url }: { url: string | null }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="b-gform">
      <span className="eyebrow">Your Google Form</span>
      {url ? (
        <>
          <p className="small muted">Send this link to the people who should answer.</p>
          <code className="b-url">{url.replace(/^https?:\/\//, '')}</code>
          <div className="row">
            <button className={copied ? 'btn sm b-go' : 'btn sm'} onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}>{copied ? '✓ Link copied' : 'Copy link'}</button>
            <a className="btn ghost sm" href={url} target="_blank" rel="noreferrer"><span className="arrow">Open</span><span className="sr-only"> the form (opens in a new tab)</span></a>
          </div>
        </>
      ) : <p className="small muted">The form link is not ready yet. Reload in a moment.</p>}
      <p className="b-warn">Editing the questions in Google Forms stops the answers from joining the library.</p>
    </div>
  )
}
