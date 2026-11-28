import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import type { Kind, MappingRow, UploadPage as Upload, UploadStatus } from '@contract/api'
import { api } from '../api'
import { Failed, KIND_LABEL, Response, Show } from './common'
import { EASE } from './landing-motion'
import './upload.css'

const reviewRoute = getRouteApi('/upload/$id')
const REWARD = 15 // shortcut: the credits for a published survey, until the contract says how much an upload pays
const STEPS = ['Send the file', 'Check the columns', 'Publish']
const STATUS: Record<UploadStatus, { label: string; tone: string }> = {
  uploaded: { label: 'Reading the file', tone: '' },
  profiling: { label: 'Reading the file', tone: '' },
  needs_review: { label: 'Needs your check', tone: 'warn' },
  publishing: { label: 'Publishing', tone: '' },
  published: { label: 'In the library', tone: 'ok' },
  failed: { label: 'Could not read', tone: 'bad' },
}
const busy = (s: UploadStatus) => s === 'uploaded' || s === 'profiling' || s === 'publishing'
const rise = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: EASE } }
const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`)
const titleFrom = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase())

// The CSV's first row, read in the browser before anything is sent, so the visitor sees at once what we found.
// shortcut: a quick split for the preview only (quotes kept together, no multi-line headers); the api reads the file itself.
async function headerOf(file: File) {
  const first = (await file.slice(0, 64 * 1024).text()).split(/\r?\n/)[0] ?? ''
  return first.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.trim().replace(/^"|"$/g, '').replace(/""/g, '"')).filter(Boolean)
}

// The three steps as one thin line: done ones ticked in sage, the current one marked.
function Steps({ now, failed = false }: { now: number; failed?: boolean }) {
  return (
    <ol className="up-steps" aria-label="Progress">
      {STEPS.map((s, i) => {
        const state = i < now ? 'done' : i > now ? 'next' : failed ? 'failed' : 'now'
        return (
          <li key={s} className={state} aria-current={i === now ? 'step' : undefined}>
            <span className="up-mark" aria-hidden>{state === 'done' ? '✓' : state === 'failed' ? '!' : i + 1}</span>
            <span>{s}</span>
          </li>
        )
      })}
    </ol>
  )
}

const Reward = () => <span className="up-reward"><b>+{REWARD}</b> credits once it is live</span>

// A file picker that is also a place to drop the file on.
function Drop({ file, onFile, accept, children }: { file: File | null; onFile: (f: File) => void; accept: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f) }
  return (
    <div className={['up-drop', over && 'over', file && 'has'].filter(Boolean).join(' ')}
      onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={take}>
      {children}
      <button type="button" className="btn ghost sm" onClick={() => input.current?.click()}>{file ? 'Choose another' : 'Browse'}</button>
      <input ref={input} type="file" accept={accept} hidden onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f) }} />
    </div>
  )
}

export function UploadPage() {
  const navigate = useNavigate()
  const mine = useQuery({ queryKey: ['uploads'], queryFn: () => api.listUploads() })
  const [csv, setCsv] = useState<File | null>(null)
  const [columns, setColumns] = useState<string[]>([])
  const [codebook, setCodebook] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const create = useMutation({
    mutationFn: (f: FormData) => api.createUpload({
      csv: csv!, codebook, title, description: String(f.get('description') ?? '') || null, consent: true,
    }),
    onSuccess: r => navigate({ to: '/upload/$id', params: { id: r.id } }),
  })
  const pick = async (f: File) => {
    setCsv(f)
    if (!title) setTitle(titleFrom(f.name))
    setColumns(await headerOf(f))
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-upload">
        <motion.header className="up-head" {...rise}>
          <div>
            <h1>Share your <em>data</em></h1>
            <p className="muted">Turn a survey you ran into questions others can reuse, with their answers. Nothing goes live until you check it.</p>
          </div>
          <Reward />
        </motion.header>
        <Steps now={0} />

        <div className="up-layout">
          <motion.form className="up-sheet" {...rise} onSubmit={e => { e.preventDefault(); if (csv) create.mutate(new FormData(e.currentTarget)) }}>
            <Drop file={csv} onFile={pick} accept=".csv,text/csv">
              {csv ? (
                <div className="up-file">
                  <span className="up-file-icon" aria-hidden>CSV</span>
                  <div>
                    <b>{csv.name}</b>
                    <span>{size(csv.size)}{columns.length > 0 && ` · ${columns.length} columns found`}</span>
                  </div>
                </div>
              ) : (
                <div className="up-drop-text">
                  <span className="up-drop-icon" aria-hidden>↑</span>
                  <b>Drop your CSV here</b>
                  <span>One column per question, the question text in the first row.</span>
                </div>
              )}
            </Drop>
            <AnimatePresence>
              {columns.length > 0 && (
                <motion.div className="up-columns" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.35, ease: EASE }}>
                  <span className="eyebrow">Questions we found</span>
                  <ul>
                    {columns.slice(0, 8).map((c, i) => <li key={i}>{c}</li>)}
                    {columns.length > 8 && <li className="more">+{columns.length - 8} more</li>}
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="up-fields">
              <label className="field">Title
                <input name="title" required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Student stress before exams (2026)" />
              </label>
              <label className="field">Description <span className="hint">Optional. Who answered, when, and how many people.</span>
                <textarea name="description" rows={2} placeholder="e.g. 212 master's students, online, March 2026" />
              </label>
              <div className="field">Codebook <span className="hint">Optional. A CSV that explains the answer codes (var_name, text, kind, code, label).</span>
                <Drop file={codebook} onFile={setCodebook} accept=".csv,text/csv">
                  <span className="up-small-file">{codebook ? <><b>{codebook.name}</b> · {size(codebook.size)}</> : 'No codebook. We read the codes from the data.'}</span>
                </Drop>
              </div>
            </div>

            <label className="check up-consent"><input type="checkbox" name="consent" required />
              <span>My respondents agreed that their answers can be shared anonymously.</span></label>

            <div className="up-submit">
              <button className="btn up-go" disabled={!csv || create.isPending}>{create.isPending ? 'Sending…' : <span className="arrow">Send and check the columns</span>}</button>
              <span className="muted small">{csv ? 'Next, you check how we read each column.' : 'Choose a CSV file first.'}</span>
            </div>
            {create.isError && <Failed error={create.error} signInTo="share data" />}
          </motion.form>

          <aside className="up-side" aria-labelledby="up-mine">
            <h2 id="up-mine" className="eyebrow">Your uploads</h2>
            <Show q={mine} signInTo="share data">
              {list => list.length === 0 ? <p className="muted small">No uploads yet. Files you send appear here.</p> : (
                <ul className="up-list">
                  {list.map(u => (
                    <li key={u.id}>
                      <Link to="/upload/$id" params={{ id: u.id }}>
                        <b>{u.title}</b>
                        <span className="up-meta">
                          <span className={`tag ${STATUS[u.status].tone}`}>{STATUS[u.status].label}</span>
                          <span>{new Date(u.createdAt).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        </span>
                        <span className="up-open arrow">{u.status === 'needs_review' ? 'Continue' : 'Open'}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Show>
            <div className="up-how">
              <span className="eyebrow">What happens next</span>
              <ol>
                <li>We read each column and guess its answer type.</li>
                <li>You check them, and decide on anything that could identify people.</li>
                <li>You publish. Its questions join the library, and you earn {REWARD} credits.</li>
              </ol>
            </div>
          </aside>
        </div>
      </div>
    </MotionConfig>
  )
}

export function UploadReviewPage() {
  const { id } = reviewRoute.useParams()
  const upload = useQuery({
    queryKey: ['upload', id], queryFn: () => api.getUpload(id),
    refetchInterval: q => (q.state.data && busy(q.state.data.status) ? 3000 : false),
  })
  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-upload">
        <Link to="/upload" className="back">← All uploads</Link>
        <Show q={upload} signInTo="share data">{u => <Review u={u} />}</Show>
      </div>
    </MotionConfig>
  )
}

function Review({ u }: { u: Upload }) {
  const client = useQueryClient()
  // Local until saved: the column fixes, and the privacy choices already sent (shown before the next refetch).
  const [edits, setEdits] = useState<MappingRow[] | null>(null)
  const [choices, setChoices] = useState<Record<string, 'drop' | 'keep' | null>>({})
  const rows = edits ?? u.mapping
  const refresh = () => client.invalidateQueries({ queryKey: ['upload', u.id] })
  const save = useMutation({ mutationFn: () => api.saveMapping(u.id, rows), onSuccess: refresh })
  const decide = useMutation({
    mutationFn: (v: { column: string; action: 'drop' | 'keep' }) => api.reviewPrivacy(u.id, v.column, v.action),
    onSuccess: (_, v) => { setChoices(c => ({ ...c, [v.column]: v.action })); refresh() },
  })
  const publish = useMutation({
    mutationFn: async () => { await api.saveMapping(u.id, rows); await api.publishUpload(u.id) },
    onSuccess: refresh,
  })

  const action = (column: string) => (column in choices ? choices[column] : u.privacy.find(p => p.column === column)?.action ?? null)
  const flag = (column: string) => u.privacy.find(p => p.column === column)
  // each edit builds on the latest list, so two quick clicks both count
  const change = (next: (r: MappingRow[]) => MappingRow[]) => { setEdits(prev => next(prev ?? u.mapping)); save.reset() }
  const edit = (i: number, patch: Partial<MappingRow>) => change(list => list.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const kept = rows.filter(r => action(r.column) !== 'drop')
  const checked = kept.filter(r => r.confirmed).length
  const decided = u.privacy.filter(p => action(p.column)).length
  const status = publish.isSuccess && u.status === 'needs_review' ? 'publishing' : u.status

  const head = (
    <motion.header className="up-review-head" {...rise}>
      <span className="up-src">{u.fileName}</span>
      <h1>{u.title}</h1>
      {u.description && <p className="muted">{u.description}</p>}
    </motion.header>
  )

  if (status === 'uploaded' || status === 'profiling') {
    return (
      <>
        {head}<Steps now={0} />
        <div className="up-state" role="status">
          <span className="up-spinner" aria-hidden />
          <div><b>Reading your file…</b><p className="muted small">This page updates by itself when it is done.</p></div>
        </div>
      </>
    )
  }

  if (status === 'failed') {
    return (
      <>
        {head}<Steps now={0} failed />
        <div className="up-state bad">
          <div>
            <b>We could not read this file.</b>
            {u.error && <p className="alert" role="alert">{u.error}</p>}
            <p className="muted small">Check that it is a CSV with the question text in the first row, then send it again.</p>
          </div>
          <Link to="/upload" className="btn"><span className="arrow">Try another file</span></Link>
        </div>
      </>
    )
  }

  if (status === 'publishing' || status === 'published') {
    const live = status === 'published'
    return (
      <>
        {head}<Steps now={live ? STEPS.length : 2} />
        <motion.div className="up-done" {...rise} role="status">
          <motion.span className="up-stamp" initial={{ opacity: 0, scale: 1.5, rotate: -14 }} animate={{ opacity: 1, scale: 1, rotate: -6 }} transition={{ duration: 0.4, ease: EASE, delay: 0.15 }}>
            {live ? 'In the library' : 'Publishing'}
          </motion.span>
          <h2>{live ? <>Your survey is <em>in the library.</em></> : <>Publishing <em>your survey…</em></>}</h2>
          <p className="muted">{live ? `Others can now find its questions and answers. Your ${REWARD} credits are in your profile.` : `This takes a moment. You earn ${REWARD} credits once it is live.`}</p>
          {u.surveyId && <Link to="/surveys/$id" params={{ id: u.surveyId }} className="btn up-go"><span className="arrow">Open the new survey</span></Link>}
        </motion.div>
      </>
    )
  }

  const ready = checked === kept.length && decided === u.privacy.length
  return (
    <>
      {head}<Steps now={ready ? 2 : 1} />
      <div className="up-layout">
        <motion.section className="up-sheet up-review" {...rise} aria-labelledby="up-cols">
          <div className="up-sheet-top">
            <div>
              <h2 id="up-cols">How it will read <em>in the library</em></h2>
              <p className="muted small">We guessed each column's answer type. Fix any guess, then mark it as right.</p>
            </div>
            <button className="btn ghost sm" disabled={checked === kept.length} onClick={() => change(list => list.map(r => ({ ...r, confirmed: true })))}>All look right</button>
          </div>
          <ol className="up-rows">
            {rows.map((m, i) => {
              const f = flag(m.column)
              const a = action(m.column)
              return (
                <motion.li key={m.column} layout className={['up-row', a === 'drop' && 'dropped', m.confirmed && a !== 'drop' && 'ok', f && 'flagged'].filter(Boolean).join(' ')}
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE, delay: i * 0.05 }}>
                  <span className="up-n">{i + 1}</span>
                  <div className="up-row-main">
                    <b className="up-q">{m.text}</b>
                    {m.column !== m.text && <span className="muted small">Column “{m.column}”</span>}
                    {f && (
                      <div className="up-flag">
                        <span className="up-flag-text">⚑ {f.problem}. It could identify your respondents.</span>
                        {a === 'drop'
                          ? <span className="up-flag-done">Will be left out of the published data. <button type="button" className="up-link" onClick={() => setChoices(c => ({ ...c, [m.column]: null }))}>Undo</button></span>
                          : (
                            <div className="up-flag-choices" role="group" aria-label={`What to do with “${m.column}”`}>
                              <button type="button" className="up-pill danger" onClick={() => decide.mutate({ column: m.column, action: 'drop' })}>Remove this column (recommended)</button>
                              <button type="button" className={a === 'keep' ? 'up-pill on' : 'up-pill'} aria-pressed={a === 'keep'} onClick={() => decide.mutate({ column: m.column, action: 'keep' })}>Keep it</button>
                            </div>
                          )}
                      </div>
                    )}
                    {a !== 'drop' && <Response kind={m.kind} options={m.options} top={null} compact />}
                  </div>
                  {a !== 'drop' && (
                    <div className="up-row-side">
                      <label className="up-kind">
                        <span className="sr-only">Answer type of “{m.text}”</span>
                        <select value={m.kind} onChange={e => edit(i, { kind: e.target.value as Kind, confirmed: true })}>
                          {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                        </select>
                      </label>
                      <span className="up-guess">our guess · {Math.round(m.confidence * 100)}% sure</span>
                      <button type="button" className={m.confirmed ? 'up-right on' : 'up-right'} aria-pressed={m.confirmed} onClick={() => edit(i, { confirmed: !m.confirmed })}>
                        {m.confirmed ? '✓ Looks right' : 'Looks right?'}
                      </button>
                    </div>
                  )}
                </motion.li>
              )
            })}
          </ol>
        </motion.section>

        <aside className="up-publish" aria-labelledby="up-pub">
          <h2 id="up-pub" className="eyebrow">Before you publish</h2>
          <div className="up-meter">
            <span>Columns checked</span><b>{checked} / {kept.length}</b>
            <span className="up-meter-bar"><motion.i initial={false} animate={{ width: `${kept.length ? (checked / kept.length) * 100 : 100}%` }} transition={{ duration: 0.5, ease: EASE }} /></span>
          </div>
          <div className="up-meter">
            <span>Privacy decided</span><b>{decided} / {u.privacy.length}</b>
            <span className="up-meter-bar"><motion.i initial={false} animate={{ width: `${u.privacy.length ? (decided / u.privacy.length) * 100 : 100}%` }} transition={{ duration: 0.5, ease: EASE }} /></span>
          </div>
          <button className="btn up-go" disabled={!ready || publish.isPending} aria-describedby="up-pub-hint" onClick={() => publish.mutate()}>
            {publish.isPending ? 'Publishing…' : 'Publish to the library'}
          </button>
          <p id="up-pub-hint" className="muted small">{ready ? 'Its questions go live for everyone.' : 'Check every column and decide on each flag to publish.'}</p>
          <Reward />
          <button className="up-link" disabled={!edits || save.isPending} onClick={() => save.mutate()}>Save and finish later</button>
          {save.isSuccess && <p className="success small" role="status">Saved.</p>}
          {[save, decide, publish].map((m, i) => m.isError && <Failed key={i} error={m.error} signInTo="share data" />)}
        </aside>
      </div>
    </>
  )
}
