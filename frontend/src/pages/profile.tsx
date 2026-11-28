import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { motion, MotionConfig } from 'motion/react'
import type { LedgerEntry, LedgerReason, Notice, NoticeType, Settings, SurveySummary } from '@contract/api'
import { api } from '../api'
import { CountUp, Failed, Ring, Show, SurveyLink, sourceName, years } from './common'
import { EASE } from './landing-motion'
import './profile.css'

const NOTICE: Record<NoticeType, string> = { answers: 'My survey gets new answers', requests: 'A respondent request closes', uploads: 'My shared data is published' }
const short = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const initials = (name: string) => name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
const rise = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: EASE } }

// One account page: the credits, the badges you earned (and how to earn the rest), your library, your notifications.
export function ProfilePage() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-profile">
        <Show q={me}>
          {m => m.signedIn ? (
            <>
              <motion.header className="pf-head" {...rise}>
                <span className="pf-avatar" aria-hidden>{initials(m.name)}</span>
                <div>
                  <h1>{m.name}</h1>
                  <p className="muted">{m.email} · signed in with Google</p>
                </div>
                <SignOut />
              </motion.header>
              <Wallet />
              <div className="pf-bottom">
                <Library />
                <SettingsForm settings={m.settings} notices={m.notices} />
              </div>
            </>
          ) : (
            <div className="pf-out">
              <h1>Your <em>profile</em></h1>
              <p className="muted">Your credits, badges and downloads live here.</p>
              <Failed error={{ error: 'not_signed_in' }} signInTo="see your profile" />
            </div>
          )}
        </Show>
      </div>
    </MotionConfig>
  )
}

// Earned: every credit received except refunds. Spent: every credit paid, less what came back as refunds.
function totals(ledger: LedgerEntry[]) {
  const sum = (f: (e: LedgerEntry) => boolean) => ledger.filter(f).reduce((a, e) => a + e.amount, 0)
  const refunds = sum(e => e.reason === 'refund')
  return { earned: sum(e => e.amount > 0 && e.reason !== 'refund'), spent: -sum(e => e.amount < 0) - refunds }
}

// The balance over time, from the ledger: a line that draws itself, with the area under it softly filled.
function Trend({ points }: { points: { at: string; balance: number }[] }) {
  if (points.length < 2) return null
  const max = Math.max(...points.map(p => p.balance), 1)
  const xy = points.map((p, i) => [(i / (points.length - 1)) * 100, 36 - (p.balance / max) * 32] as const)
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
  const last = xy.at(-1)!
  return (
    <figure className="pf-trend">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-label={`Balance from ${points[0].balance} to ${points.at(-1)!.balance} credits`}>
        <defs><linearGradient id="pf-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9dbcaf" stopOpacity="0.45" /><stop offset="1" stopColor="#9dbcaf" stopOpacity="0" /></linearGradient></defs>
        <motion.path d={`${line} L100 40 L0 40 Z`} fill="url(#pf-area)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.6 }} />
        <motion.path d={line} className="pf-line" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: EASE }} vectorEffect="non-scaling-stroke" />
      </svg>
      <motion.span className="pf-dot" style={{ left: `${last[0]}%`, top: `${(last[1] / 40) * 100}%` }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.3, type: 'spring', stiffness: 400, damping: 16 }} />
      <figcaption><span>{short(points[0].at)}</span><span>Balance over time</span><span>{short(points.at(-1)!.at)}</span></figcaption>
    </figure>
  )
}

// ---------- badges ----------

// The medals are images in /public/badges, one per badge id; "not yet" is the same image in grey.
const IDS = ['welcome', 'share', 'maker', 'research', 'helper', 'curator', 'library', 'generous'] as const
type Badge = { id: (typeof IDS)[number]; name: string; text: string; have: number; need: number; unit: string; to: string; how: string; at?: string }

// Every badge comes from what the api already sends: the credit ledger, your surveys and your uploads.
function badges(ledger: LedgerEntry[], forms: number, uploads: number, earned: number): Badge[] {
  const of = (r: LedgerReason) => ledger.filter(e => e.reason === r)
  const first = (r: LedgerReason) => of(r)[0]?.at
  return [
    { id: 'welcome', name: 'Welcome', text: 'Joined the library', have: 1, need: 1, unit: '', to: '/search', how: '', at: first('signup') },
    { id: 'share', name: 'First share', text: 'Shared a survey with its data', have: Math.max(of('upload').length, uploads ? 1 : 0), need: 1, unit: 'dataset', to: '/upload', how: 'Share your data', at: first('upload') },
    { id: 'maker', name: 'Survey maker', text: 'Built a survey from library questions', have: Math.min(forms, 1), need: 1, unit: 'survey', to: '/forms', how: 'Build a survey' },
    { id: 'research', name: 'Researcher', text: 'Unlocked a full dataset', have: of('download').length, need: 1, unit: 'dataset', to: '/search', how: 'Find data to unlock', at: first('download') },
    { id: 'helper', name: 'Helper', text: 'Answered 5 classmates’ forms', have: of('answer').length, need: 5, unit: 'forms', to: '/earn', how: 'Answer a form' },
    { id: 'curator', name: 'Curator', text: 'Checked 10 question pairs', have: of('curation').length, need: 10, unit: 'pairs', to: '/earn', how: 'Check a pair' },
    { id: 'library', name: 'Library builder', text: 'Added your survey’s answers to the library', have: of('publish').length, need: 1, unit: 'survey', to: '/forms', how: 'Publish your answers', at: first('publish') },
    { id: 'generous', name: 'Generous', text: 'Earned 50 credits by helping', have: earned, need: 50, unit: 'credits', to: '/earn', how: 'Keep helping' },
  ]
}

function BadgeCard({ b, i }: { b: Badge; i: number }) {
  const done = b.have >= b.need
  const state = done ? 'earned' : b.have > 0 ? 'progress' : 'locked'
  return (
    <motion.li className={`pf-badge ${state}`} initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: EASE, delay: 0.15 + i * 0.05 }}>
      <span className="pf-medal">
        <Ring share={done ? 1 : b.have / b.need}>
          <motion.img src={`/badges/${b.id}.webp`} alt="" width={160} height={160} loading="lazy" draggable={false}
            initial={done ? { scale: 0.6, rotate: -12 } : false} animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.25 + i * 0.06 }} />
        </Ring>
      </span>
      <div className="pf-badge-text">
        <b>{b.name}</b>
        <span>{b.text}</span>
      </div>
      {done ? (
        <span className="pf-badge-state"><span className="pf-badge-done">✓ Earned{b.at ? ` ${short(b.at)}` : ''}</span></span>
      ) : (
        <span className="pf-badge-state">
          <span className="pf-badge-count">{b.have > 0 ? `${b.have} / ${b.need} ${b.unit}` : 'Not yet'}</span>
          <Link to={b.to} search={b.to === '/search' ? { q: '' } : undefined} className="pf-badge-how">{b.how}<span aria-hidden>→</span></Link>
        </span>
      )}
    </motion.li>
  )
}

function Wallet() {
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => api.wallet() })
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms() })
  const uploads = useQuery({ queryKey: ['uploads'], queryFn: () => api.listUploads() })
  useEffect(() => {
    if (wallet.data && location.hash === '#credits') document.getElementById('credits')?.scrollIntoView()
  }, [wallet.data])
  return (
    <Show q={wallet}>
      {w => {
        const t = totals(w.ledger)
        let run = 0 // the balance after each entry, oldest first
        const points = [...w.ledger].sort((a, b) => a.at.localeCompare(b.at)).map(e => ({ at: e.at, balance: (run += e.amount) }))
        const earnedShare = t.earned + t.spent ? t.earned / (t.earned + t.spent) : 1
        const list = badges(w.ledger, forms.data?.length ?? 0, uploads.data?.length ?? 0, t.earned)
        const got = list.filter(b => b.have >= b.need).length
        return (
          <>
            <motion.section id="credits" className="pf-band" aria-labelledby="credits-title" {...rise}>
              <div className="pf-balance">
                <h2 id="credits-title" className="eyebrow">Your credits</h2>
                <b className="pf-big"><CountUp value={w.balance} /></b>
                <div className="pf-split" aria-label={`${t.earned} earned, ${t.spent} spent`}>
                  <motion.i className="earned" initial={{ width: 0 }} animate={{ width: `${earnedShare * 100}%` }} transition={{ duration: 0.9, ease: EASE, delay: 0.3 }} />
                  <motion.i className="spent" initial={{ width: 0 }} animate={{ width: `${(1 - earnedShare) * 100}%` }} transition={{ duration: 0.9, ease: EASE, delay: 0.3 }} />
                </div>
                <p className="pf-legend"><span className="earned">+{t.earned} earned</span><span className="spent">−{t.spent} spent</span></p>
                <div className="pf-actions">
                  <Link to="/earn" className="btn pf-light"><span className="arrow">Earn credits</span></Link>
                  <Link to="/search" search={{ q: '' }} className="btn pf-ghost">Find data to unlock</Link>
                </div>
              </div>
              <Trend points={points} />
            </motion.section>

            <motion.section className="pf-badges" aria-labelledby="badges-title" {...rise}>
              <div className="pf-badges-head">
                <div>
                  <h2 id="badges-title">Your <em>badges</em></h2>
                  <p className="muted">Each one marks a way you helped the library. The grey ones are waiting for you.</p>
                </div>
                <div className="pf-badges-score">
                  <b><CountUp value={got} /></b><span>of {list.length} earned</span>
                  <span className="pf-badges-bar" aria-hidden><motion.i initial={{ width: 0 }} animate={{ width: `${(got / list.length) * 100}%` }} transition={{ duration: 1, ease: EASE, delay: 0.3 }} /></span>
                </div>
              </div>
              <ul>{list.map((b, i) => <BadgeCard key={b.id} b={b} i={i} />)}</ul>
            </motion.section>
          </>
        )
      }}
    </Show>
  )
}

// ---------- your library and your notifications ----------

function Library() {
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => api.wallet() })
  const uploads = useQuery({ queryKey: ['uploads'], queryFn: () => api.listUploads() })
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms() })
  const tile = (n: number | undefined) => (n === undefined ? <b>…</b> : <b><CountUp value={n} /></b>)
  return (
    <motion.section className="pf-card" aria-labelledby="library-title" {...rise}>
      <h2 id="library-title">Your <em>library</em></h2>
      <div className="pf-work">
        <Link to="/forms" className="pf-tile">{tile(forms.data?.length)}<span className="arrow">Surveys you built</span></Link>
        <Link to="/upload" className="pf-tile lilac">{tile(uploads.data?.length)}<span className="arrow">Datasets you shared</span></Link>
      </div>
      <span className="pf-group">Unlocked datasets</span>
      {wallet.data?.unlocked.length ? (
        <ul className="pf-unlocked">{wallet.data.unlocked.map(s => <Unlocked key={s.id} s={s} />)}</ul>
      ) : <p className="muted small">None yet. A full dataset you unlock from a survey page stays here, free to download again.</p>}
    </motion.section>
  )
}

// Downloading again is free; each click fetches a fresh short-lived link.
function Unlocked({ s }: { s: SurveySummary }) {
  const download = useMutation({ mutationFn: () => api.download(s.id) })
  return (
    <li>
      <div>
        <span className="pf-src">{sourceName(s)} · {years(s)}</span>
        <SurveyLink s={s} />
        <span aria-live="polite" className="small">
          {download.data && <><a className="success" href={download.data.url}>Your file is ready</a> <span className="muted">· until {time(download.data.expiresAt)}</span></>}
        </span>
      </div>
      <button className="btn sm pf-go" disabled={download.isPending} onClick={() => download.mutate()}>{download.isPending ? 'Preparing…' : 'Download'}</button>
      {download.isError && <Failed error={download.error} />}
    </li>
  )
}

// A switch: a checkbox drawn as a sliding toggle.
function Switch({ on, onChange, children, hint }: { on: boolean; onChange: () => void; children: string; hint?: string }) {
  return (
    <label className="pf-switch">
      <input type="checkbox" role="switch" checked={on} onChange={onChange} />
      <span className="pf-track" aria-hidden><motion.span className="pf-knob" layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} /></span>
      <span className="pf-switch-text">{children}{hint && <span>{hint}</span>}</span>
    </label>
  )
}

// Opening the profile marks the notices as seen, which clears the dot on the account button.
function SettingsForm({ settings, notices }: { settings: Settings; notices: Notice[] }) {
  const client = useQueryClient()
  const save = useMutation({ mutationFn: (s: Settings) => api.saveSettings(s), onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }) })
  const seen = useMutation({ mutationFn: () => api.markNoticesSeen(), onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }) })
  const unread = notices.some(n => !n.read)
  const markSeen = seen.mutate
  useEffect(() => { if (unread) markSeen() }, [unread, markSeen])
  // Show the new value while it saves; ignore clicks until then so two saves never race.
  const s = save.isPending ? save.variables : settings
  const set = (next: Settings) => { if (!save.isPending) save.mutate(next) }
  return (
    <motion.section id="settings" className="pf-card" aria-labelledby="settings-title" {...rise}>
      <div className="pf-card-head">
        <h2 id="settings-title">Your <em>notifications</em></h2>
        <span className="pf-saved" aria-live="polite">{save.isPending ? 'Saving…' : save.isSuccess ? 'Saved ✓' : 'Saves on its own'}</span>
      </div>
      {notices.length > 0 && (
        <ul className="pf-notices" id="notices">
          {notices.map(n => (
            <li key={n.id}><a href={n.href}>{!n.read && <span className="pf-new" aria-label="New" />}<span>{n.text}</span><span aria-hidden>→</span></a></li>
          ))}
        </ul>
      )}
      <span className="pf-group">Tell me when</span>
      {(Object.keys(NOTICE) as NoticeType[]).map(type => (
        <Switch key={type} on={s.notices[type]} onChange={() => set({ ...s, notices: { ...s.notices, [type]: !s.notices[type] } })}>{NOTICE[type]}</Switch>
      ))}
      <span className="pf-group">New Google Forms</span>
      <Switch on={s.shareAnswersByDefault} onChange={() => set({ ...s, shareAnswersByDefault: !s.shareAnswersByDefault })}
        hint="The starting choice for each new form. You can still change it per form.">Add consented answers to the library</Switch>
      {save.isError && <Failed error={save.error} />}
    </motion.section>
  )
}

function SignOut() {
  const client = useQueryClient()
  const signOut = useMutation({ mutationFn: () => api.signOut(), onSuccess: () => client.invalidateQueries() })
  return (
    <div className="pf-signout">
      <button className="btn ghost sm" disabled={signOut.isPending} onClick={() => signOut.mutate()}>Sign out</button>
      {signOut.isError && <Failed error={signOut.error} />}
    </div>
  )
}
