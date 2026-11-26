import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { LedgerEntry, LedgerReason, NoticeType, Settings, SurveySummary } from '@contract/api'
import { api } from '../api'
import { Failed, LevelTag, Show, SurveyLink } from './common'

const REASON: Record<LedgerReason, string> = {
  signup: 'Welcome credits', upload: 'Survey published', publish: 'Form answers published', download: 'Dataset download',
  hold: 'Respondents requested', refund: 'Unused credits returned', answer: 'Answered a form', curation: 'Checked a question pair',
}
const NOTICE: Record<NoticeType, string> = { answers: 'Answers received', requests: 'Respondent request closed', uploads: 'Upload published' }

// One account page: Account, Credits, Activity, Notices, Settings. Built only from calls that already exist.
export function ProfilePage() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  return (
    <Show q={me}>
      {m => m.signedIn ? (
        <>
          <header className="page-head">
            <span className="eyebrow">Profile</span>
            <h1>{m.name}</h1>
            <p className="lede">{m.email} · signed in with Google</p>
          </header>
          <Credits />
          <Activity />
          <Notices notices={m.notices} />
          <SettingsForm settings={m.settings} />
          <SignOut />
        </>
      ) : <Failed error={{ error: 'not_signed_in' }} signInTo="see your profile" />}
    </Show>
  )
}

// Earned: every credit received except refunds. Spent: every credit paid, less what came back as refunds.
function totals(ledger: LedgerEntry[]) {
  const sum = (f: (e: LedgerEntry) => boolean) => ledger.filter(f).reduce((a, e) => a + e.amount, 0)
  const refunds = sum(e => e.reason === 'refund')
  return { earned: sum(e => e.amount > 0 && e.reason !== 'refund'), spent: -sum(e => e.amount < 0) - refunds }
}

function Credits() {
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => api.wallet() })
  const [all, setAll] = useState(false)
  useEffect(() => {
    if (wallet.data && location.hash === '#credits') document.getElementById('credits')?.scrollIntoView()
  }, [wallet.data])
  return (
    <section id="credits" className="section stack">
      <span className="eyebrow">Credits</span>
      <Show q={wallet}>
        {w => {
          const t = totals(w.ledger)
          const rows = [...w.ledger].reverse()
          return (
            <>
              <div className="stats">
                <div className="stat"><span className="num">{w.balance}</span><span className="label">balance</span></div>
                <div className="stat"><span className="num">+{t.earned}</span><span className="label">earned</span></div>
                <div className="stat"><span className="num">−{t.spent}</span><span className="label">spent</span></div>
              </div>
              <div className="split">
                <div className="stack">
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>Date</th><th>What</th><th className="right">Credits</th></tr></thead>
                      <tbody>
                        {(all ? rows : rows.slice(0, 20)).map(e => (
                          <tr key={e.id}>
                            <td className="muted">{new Date(e.at).toLocaleDateString('en-GB')}</td>
                            <td>{REASON[e.reason]}<br /><span className="muted small">{e.ref}</span></td>
                            <td className="right">{e.amount > 0 ? <span className="plus">+{e.amount}</span> : <span className="minus">{e.amount}</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {rows.length > 20 && !all && <div><button className="btn ghost sm" onClick={() => setAll(true)}>Show all {rows.length}</button></div>}
                </div>
                <aside className="card soft stack">
                  <span className="eyebrow">Unlocked datasets</span>
                  {w.unlocked.length ? <ul className="list">{w.unlocked.map(s => <Unlocked key={s.id} s={s} />)}</ul> : <p className="muted small">No dataset unlocked yet.</p>}
                </aside>
              </div>
            </>
          )
        }}
      </Show>
    </section>
  )
}

// Downloading again is free; each click fetches a fresh short-lived link.
function Unlocked({ s }: { s: SurveySummary }) {
  const download = useMutation({ mutationFn: () => api.download(s.id) })
  return (
    <li>
      <SurveyLink s={s} />
      <span className="row"><LevelTag level={s.dataLevel} /><button className="btn ghost sm" disabled={download.isPending} onClick={() => download.mutate()}>Download again</button></span>
      {download.data && <a className="small" href={download.data.url}>Your file (link valid until {download.data.expiresAt})</a>}
      {download.isError && <Failed error={download.error} />}
    </li>
  )
}

function Activity() {
  const uploads = useQuery({ queryKey: ['uploads'], queryFn: () => api.listUploads() })
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms() })
  return (
    <section className="section stack">
      <span className="eyebrow">Activity</span>
      <div className="rows">
        <Link to="/upload"><span>{uploads.data?.length ?? '…'} uploads</span><span className="go">→</span></Link>
        <Link to="/forms"><span>{forms.data?.length ?? '…'} surveys</span><span className="go">→</span></Link>
      </div>
    </section>
  )
}

// Opening the profile marks the notices as seen, which clears the dot on the account button.
function Notices({ notices }: { notices: { id: string; text: string; href: string; read: boolean }[] }) {
  const client = useQueryClient()
  const seen = useMutation({ mutationFn: () => api.markNoticesSeen(), onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }) })
  const unread = notices.some(n => !n.read)
  const markSeen = seen.mutate
  useEffect(() => { if (unread) markSeen() }, [unread, markSeen])
  return (
    <section className="section stack">
      <span className="eyebrow">Notices</span>
      {notices.length ? (
        <ul className="list">{notices.map(n => <li key={n.id}><a className="qlink" href={n.href}>{n.text}</a>{!n.read && <span className="tag warn">new</span>}</li>)}</ul>
      ) : <p className="muted small">No notices.</p>}
    </section>
  )
}

function SettingsForm({ settings }: { settings: Settings }) {
  const client = useQueryClient()
  const save = useMutation({ mutationFn: (s: Settings) => api.saveSettings(s), onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }) })
  const toggle = (type: NoticeType) => save.mutate({ ...settings, notices: { ...settings.notices, [type]: !settings.notices[type] } })
  return (
    <section className="section stack">
      <span className="eyebrow">Settings</span>
      <div className="card stack">
        <label className="check">
          <input type="checkbox" checked={settings.shareAnswersByDefault} disabled={save.isPending}
            onChange={() => save.mutate({ ...settings, shareAnswersByDefault: !settings.shareAnswersByDefault })} />
          Let consented answers join the library (default for new Google Forms)
        </label>
        <hr className="divider" style={{ margin: 0 }} />
        <span className="small muted">Show notices about</span>
        {(Object.keys(NOTICE) as NoticeType[]).map(type => (
          <label key={type} className="check">
            <input type="checkbox" checked={settings.notices[type]} disabled={save.isPending} onChange={() => toggle(type)} />
            {NOTICE[type]}
          </label>
        ))}
        {save.isError && <Failed error={save.error} />}
      </div>
    </section>
  )
}

function SignOut() {
  const client = useQueryClient()
  const signOut = useMutation({ mutationFn: () => api.signOut(), onSuccess: () => client.invalidateQueries() })
  return (
    <section className="section">
      <button className="btn ghost" onClick={() => signOut.mutate()}>Sign out</button>
      {signOut.isError && <Failed error={signOut.error} />}
    </section>
  )
}
