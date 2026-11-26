import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import type { UploadStatus } from '@contract/api'
import { api } from '../api'
import { Failed, KIND_LABEL, PageHead, Show } from './common'

const STEP: Record<UploadStatus, number> = { uploaded: 1, profiling: 1, needs_review: 2, publishing: 3, published: 3, failed: 1 }

const reviewRoute = getRouteApi('/upload/$id')

// Wizard: 1. send the file (/upload), 2. check how each column was read, 3. decide on privacy flags, then publish (/upload/<id>).
export function UploadPage() {
  const navigate = useNavigate()
  const mine = useQuery({ queryKey: ['uploads'], queryFn: () => api.listUploads() })
  const create = useMutation({
    mutationFn: (f: FormData) =>
      api.createUpload({
        csv: f.get('csv') as File,
        codebook: (f.get('codebook') as File)?.size ? (f.get('codebook') as File) : null,
        title: String(f.get('title') ?? ''),
        description: String(f.get('description') ?? '') || null,
        consent: true,
      }),
    onSuccess: r => navigate({ to: '/upload/$id', params: { id: r.id } }),
  })
  return (
    <>
      <PageHead eyebrow="Share data" title={<>Share your data, <em>earn credits.</em></>}
        lede="Upload a CSV with your questions in the header row. We read each column, flag personal data, and you decide before anything is published." />

      <div className="split">
        <form className="card stack" onSubmit={e => { e.preventDefault(); create.mutate(new FormData(e.currentTarget)) }}>
          <span className="eyebrow">Step 1 · Send the file</span>
          <label className="field">Title<input name="title" required placeholder="e.g. Student stress before exams (2026)" /></label>
          <label className="field">Description<input name="description" placeholder="Who answered, when, how many" /></label>
          <label className="field">Data file <span className="hint">CSV, one column per question, question text in the header row</span><input type="file" name="csv" accept=".csv" required /></label>
          <label className="field">Codebook <span className="hint">Optional, CSV template: var_name, text, kind, code, label</span><input type="file" name="codebook" accept=".csv" /></label>
          <label className="check"><input type="checkbox" name="consent" required /> My respondents agreed that their answers can be reused anonymously.</label>
          <div><button className="btn" disabled={create.isPending}>{create.isPending ? 'Uploading…' : 'Upload'}</button></div>
          {create.isError && <Failed error={create.error} />}
        </form>

        <aside className="card soft stack">
          <span className="eyebrow">My uploads</span>
          <Show q={mine} signInTo="share data">
            {list => list.length === 0 ? <p className="muted small">No uploads yet.</p> : (
              <ul className="list">
                {list.map(u => (
                  <li key={u.id} className="row" style={{ justifyContent: 'space-between' }}>
                    <span><b style={{ fontWeight: 500 }}>{u.title}</b><br /><span className="muted small">{u.status.replace('_', ' ')}</span></span>
                    <Link to="/upload/$id" params={{ id: u.id }} className="btn ghost sm">Review</Link>
                  </li>
                ))}
              </ul>
            )}
          </Show>
        </aside>
      </div>
    </>
  )
}

export function UploadReviewPage() {
  const { id } = reviewRoute.useParams()
  const client = useQueryClient()
  const upload = useQuery({
    queryKey: ['upload', id], queryFn: () => api.getUpload(id),
    refetchInterval: q => (q.state.data?.status === 'uploaded' || q.state.data?.status === 'profiling' ? 3000 : false),
  })
  const refresh = () => client.invalidateQueries({ queryKey: ['upload', id] })
  const save = useMutation({ mutationFn: () => api.saveMapping(id, upload.data?.mapping ?? []), onSuccess: refresh })
  const decide = useMutation({ mutationFn: (v: { column: string; action: 'drop' | 'keep' }) => api.reviewPrivacy(id, v.column, v.action), onSuccess: refresh })
  const publish = useMutation({ mutationFn: () => api.publishUpload(id), onSuccess: refresh })
  return (
    <section className="section stack" style={{ gap: '1.5rem' }}>
      <Show q={upload} signInTo="share data">
        {u => u.status === 'uploaded' || u.status === 'profiling' ? <p className="muted">Reading your file…</p> : (
          <>
            <div className="section-head">
              <div className="stack" style={{ gap: '0.5rem' }}><span className="eyebrow">Review · {u.fileName}</span><h2>{u.title}</h2></div>
              <ol className="steps" style={{ flex: '1 1 22rem', padding: 0, margin: 0 }}>
                {['Send', 'Check columns', 'Privacy & publish'].map((s, i) => (
                  <li key={s} className={i + 1 < STEP[u.status] ? 'done' : i + 1 === STEP[u.status] ? 'now' : ''}>{s}</li>
                ))}
              </ol>
            </div>
            {u.error && <Failed error={{ error: 'invalid_upload', message: u.error }} />}
            {u.status === 'failed' && <div><Link to="/upload" className="btn ghost sm">Try another file</Link></div>}
            {u.surveyId && <div><Link to="/surveys/$id" params={{ id: u.surveyId }} className="btn accent"><span className="arrow">Open the new survey</span></Link></div>}

            <div className="stack">
              <span className="eyebrow">Step 2 · How each column was read</span>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Column</th><th>Kind</th><th>Options</th><th className="right">Confidence</th><th>Confirmed</th></tr></thead>
                  <tbody>
                    {u.mapping.map(m => (
                      <tr key={m.column}>
                        <td>{m.text}</td><td><span className="tag">{KIND_LABEL[m.kind]}</span></td>
                        <td className="small muted">{m.options.map(o => `${o.code} ${o.label}`).join(' · ') || '—'}</td>
                        <td className="right">{Math.round(m.confidence * 100)}%</td>
                        <td>{m.confirmed ? <span className="tag ok">yes</span> : <span className="tag">not yet</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div><button className="btn ghost" onClick={() => save.mutate()}>Save mapping</button></div>
            </div>

            <div className="stack">
              <span className="eyebrow">Step 3 · Privacy flags</span>
              {u.privacy.map(p => (
                <div key={p.column} className="card row" style={{ justifyContent: 'space-between' }}>
                  <span><b style={{ fontWeight: 600 }}>{p.column}</b> · {p.problem}<br />
                    <span className={`tag ${p.action ? 'ok' : 'warn'}`} style={{ marginTop: '0.5rem' }}>{p.action ? `decided: ${p.action}` : 'needs a decision'}</span></span>
                  <span className="row">
                    <button className="btn sm" onClick={() => decide.mutate({ column: p.column, action: 'drop' })}>Drop column</button>
                    <button className="btn ghost sm" onClick={() => decide.mutate({ column: p.column, action: 'keep' })}>Keep</button>
                  </span>
                </div>
              ))}
              <div><button className="btn accent" onClick={() => publish.mutate()}>Publish to the library</button></div>
              {[save, decide, publish].map((m, i) => m.isError && <Failed key={i} error={m.error} />)}
              {publish.isSuccess && <p className="success">Sent for publishing. You earn credits once it is live.</p>}
            </div>
          </>
        )}
      </Show>
    </section>
  )
}
