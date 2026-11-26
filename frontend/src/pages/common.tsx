import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { Access, DataLevel, Distribution, Kind, Option, QuestionRef, SurveySummary } from '@contract/api'
import { api } from '../api'

export const LEVEL: Record<DataLevel, string> = { rows: 'Full data', counts: 'Answer counts only', none: 'Questions only' }
export const KIND_LABEL: Record<Kind, string> = { single: 'One choice', multi: 'Several choices', numeric: 'Number', text: 'Free text', date: 'Date' }
// Where a survey comes from, in words a student knows (the codes stay in the data).
const SOURCE: Record<string, string> = {
  ess: 'European Social Survey', gss: 'General Social Survey', sikt: 'Sikt, Norway', stackoverflow: 'Stack Overflow survey',
  twin2k: 'Twin-2K-500', upload: 'Shared by a user', openform: 'Made on OpenForm',
}
export const sourceName = (s: SurveySummary) => SOURCE[s.source] ?? s.source

export function LevelTag({ level }: { level: DataLevel }) {
  return <span className={`tag level-${level}`}><span className="dot" />{LEVEL[level]}</span>
}

export function PageHead({ eyebrow, title, lede, children }: { eyebrow: string; title: ReactNode; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
      {children && <div className="actions">{children}</div>}
    </header>
  )
}

// One message per error: signed-out visitors get a sign-in button that brings them back here; every other
// error shows the api's own message (it already says, for example, how many credits are missing).
export function Failed({ error, signInTo = 'continue' }: { error: unknown; signInTo?: string }) {
  const e = (error ?? {}) as { error?: string; message?: string }
  if (e.error === 'not_signed_in') {
    return (
      <div className="card soft stack">
        <p>Sign in to {signInTo}.</p>
        <div><button className="btn sm" onClick={() => api.signIn(location.pathname + location.search)}>Sign in with Google</button></div>
      </div>
    )
  }
  return <div className="alert" role="alert">{e.message ?? String(error)}</div>
}

export function Show<T>({ q, signInTo, children }: { q: UseQueryResult<T>; signInTo?: string; children: (data: T) => ReactNode }) {
  if (q.isPending) return <div className="loading" aria-label="Loading"><span /><span /><span /></div>
  if (q.isError) return <Failed error={q.error} signInTo={signInTo} />
  return <>{children(q.data)}</>
}

export function years(s: SurveySummary) {
  return s.yearStart === s.yearEnd ? `${s.yearStart ?? '?'}` : `${s.yearStart ?? '?'}–${s.yearEnd ?? '?'}`
}

export function SurveyMeta({ s }: { s: SurveySummary }) {
  return (
    <div className="meta">
      <span className="src">{sourceName(s)}</span><span>{years(s)}</span><span>{s.country ?? 'Several countries'}</span>
      <span>{s.nRespondents?.toLocaleString('en') ?? '?'} people</span>
    </div>
  )
}

export function SurveyLink({ s }: { s: SurveySummary }) {
  return <Link className="qlink" to="/surveys/$id" params={{ id: s.id }}>{s.title}</Link>
}

// Short part first: a battery question shows its item, with the shared stem as one muted line; anything else is clamped.
export function QuestionText({ q }: { q: Pick<QuestionRef, 'text' | 'stem' | 'item'> }) {
  if (!q.item) return <span className="clamp">{q.text}</span>
  return (
    <span className="qtext">
      <span className="clamp">…{q.item}?</span>
      {q.stem && <span className="q-stem">{q.stem}</span>}
    </span>
  )
}

// An own question of a draft survey has no page yet (its survey is created, with no data until published).
const isDraftOwn = (q: QuestionRef) => q.survey.origin === 'created' && q.survey.dataLevel === 'none'

export function QuestionLink({ q }: { q: QuestionRef }) {
  if (isDraftOwn(q)) return <span className="qlink"><QuestionText q={q} /></span>
  return <Link className="qlink" to="/questions/$" params={{ _splat: q.id }}><QuestionText q={q} /></Link>
}

// Horizontal bars, one per answer code; the most common real answer is highlighted.
export function Bars({ d, options }: { d: Distribution; options: Option[] }) {
  const total = Object.values(d.counts).reduce((a, b) => a + b, 0) || 1
  const missing = new Set(options.filter(o => o.missing).map(o => o.code))
  const valid = Object.entries(d.counts).filter(([c]) => !missing.has(c))
  const top = valid.reduce((best, cur) => (cur[1] > best[1] ? cur : best), valid[0] ?? ['', 0])[0]
  return (
    <div className="bars">
      {Object.entries(d.counts).map(([code, n]) => {
        const pct = (100 * n) / total
        const cls = missing.has(code) ? 'bar missing' : code === top ? 'bar top' : 'bar'
        return (
          <div key={code} className={cls}>
            <span>{options.find(o => o.code === code)?.label ?? code}</span>
            <div className="track"><div className="fill" style={{ width: `${pct}%` }} /></div>
            <span className="pct">{pct.toFixed(1)}%</span>
          </div>
        )
      })}
      <p className="muted small">{total.toLocaleString('en')} answers{d.by === 'country' ? ` in ${d.group}` : ''}</p>
    </div>
  )
}

// The question as a respondent sees it: choices for single/multi, a blank line otherwise. Missing codes are not shown to respondents.
export function AnswerFormat({ kind, options }: { kind: Kind; options: Option[] }) {
  const shown = options.filter(o => !o.missing)
  if (kind !== 'single' && kind !== 'multi') return <div className="answer-line">{KIND_LABEL[kind]} answer</div>
  return (
    <ul className={`choices ${kind}`}>
      {shown.map(o => <li key={o.code}>{o.label}</li>)}
    </ul>
  )
}

const LIMIT = 60

// Adds questions to a draft survey: the remembered target, else the first draft, else a new draft named after
// the search text or the survey title. The api appends on its side, so two quick adds never lose a question.
export function AddToSurvey({ questionIds, searchText, surveyTitle, label = 'Add', primary = false }: {
  questionIds: string[]; searchText?: string; surveyTitle?: string; label?: string; primary?: boolean
}) {
  const client = useQueryClient()
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms() })
  const drafts = forms.data?.filter(f => f.status === 'draft') ?? []
  const [target, setTarget] = useState(() => localStorage.getItem('addTarget'))
  const draft = drafts.find(d => d.id === target) ?? drafts[0]
  const pick = (id: string) => { localStorage.setItem('addTarget', id); setTarget(id) }
  const add = useMutation({
    mutationFn: async () => {
      const form = draft ?? await api.createForm(searchText || surveyTitle || 'My survey')
      pick(form.id)
      return { form, result: await api.addFormQuestions(form.id, questionIds) }
    },
    onSuccess: ({ form }) => {
      client.invalidateQueries({ queryKey: ['forms'] })
      client.invalidateQueries({ queryKey: ['form', form.id] })
    },
  })

  const signedOut = (forms.error as { error?: string } | null)?.error === 'not_signed_in'
  if (signedOut) return <button className="btn ghost sm" onClick={() => api.signIn(location.pathname + location.search)}>Sign in to add</button>
  if (add.isSuccess) {
    const { form, result } = add.data
    const full = result.added < questionIds.length && form.nQuestions + result.added >= LIMIT
    return (
      <span className="row small">
        <button className="btn sm added" disabled>✓ Added</button>
        {full && <span className="muted">Survey limit reached ({LIMIT})</span>}
        {!full && result.added < questionIds.length && questionIds.length > 1 && <span className="muted">{questionIds.length - result.added} already there</span>}
      </span>
    )
  }
  return (
    <span className="row small">
      <button className={primary ? 'btn' : 'btn ghost sm'} disabled={add.isPending || forms.isPending} onClick={() => add.mutate()}
        title={draft ? `Add to ${draft.title}` : 'Starts a new survey'}>+ {label}</button>
      {drafts.length > 1 && (
        <label className="add-target"><span className="sr-only">Survey to add to</span>
          <select value={draft?.id} onChange={e => pick(e.target.value)}>
            {drafts.map(d => <option key={d.id} value={d.id}>to {d.title}</option>)}
          </select>
        </label>
      )}
      {add.isError && <Failed error={add.error} signInTo="add" />}
    </span>
  )
}

export function AccessBlock({ access, surveyId }: { access: Access; surveyId: string }) {
  const download = useMutation({ mutationFn: () => api.download(surveyId) })
  if (access.kind !== 'download') {
    return (
      <div className="card soft stack">
        <span className="eyebrow">{access.kind === 'distributions' ? LEVEL.counts : LEVEL.none}</span>
        <p>This survey shares its {access.kind === 'distributions' ? 'answer counts' : 'questions'}, not a data file.</p>
        {access.sourceUrl && <a className="btn ghost sm" href={access.sourceUrl}><span className="arrow">Original source</span></a>}
      </div>
    )
  }
  return (
    <div className="card stack">
      <span className="eyebrow">Full data</span>
      <p className="num" style={{ fontSize: '2.25rem' }}>{access.owned ? 'Unlocked' : `${access.price} credits`}</p>
      <p className="muted small">{access.owned ? 'You can download it again for free.' : 'One payment, then free downloads forever.'}</p>
      <button className="btn accent" onClick={() => download.mutate()} disabled={download.isPending}>Download data</button>
      {download.data && <p className="success">Ready: <a href={download.data.url}>your file</a> · link valid until {download.data.expiresAt}</p>}
      {download.isError && <Failed error={download.error} signInTo="download data" />}
    </div>
  )
}
