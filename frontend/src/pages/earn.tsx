import { useCallback, useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import type { CurationVote, FormToAnswer, PairTask, QuestionRef } from '@contract/api'
import { api } from '../api'
import { Failed, isDraftOwn, Response, Show, sourceName, years } from './common'
import { EASE } from './landing-motion'
import './earn.css'

type Task = 'pairs' | 'forms'
const pairKey = (p: PairTask) => `${p.a.id}|${p.b.id}`
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [])
const minutes = (f: FormToAnswer) => Math.max(1, Math.round(f.nQuestions / 4)) // shortcut: about 15 s a question, until forms report a time
const swap = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.3, ease: EASE } }

// The words the other question does not use, highlighted; only when the visitor asks for it.
function Diff({ text, other, on }: { text: string; other: string; on: boolean }) {
  if (!on) return text
  const theirs = words(other)
  return text.split(/([\p{L}\p{N}']+)/u).map((part, i) => (i % 2 && !theirs.has(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part))
}

// One side: the shared opening quiet, the question itself clear, then the answer space as printed.
function Side({ q, label, other, diff }: { q: QuestionRef; label: string; other: QuestionRef; diff: boolean }) {
  const page = useQuery({ queryKey: ['question', q.id], queryFn: () => api.getQuestion(q.id) })
  const main = q.item ? `…${q.item}?` : q.text
  const [open, setOpen] = useState(false)
  return (
    <div className="earn-side">
      <div className="earn-side-top">
        <span className="earn-label">{label}</span>
        <span className="earn-src">{sourceName(q.survey)} · {years(q.survey)}</span>
      </div>
      {q.item && q.stem && (
        <button type="button" className={open ? 'earn-stem open' : 'earn-stem'} aria-expanded={open} onClick={() => setOpen(o => !o)} title={open ? undefined : 'Show the full opening'}>
          <Diff text={q.stem} other={other.text} on={diff} />
        </button>
      )}
      <p className="earn-text"><Diff text={main} other={other.text} on={diff} /></p>
      {page.data ? <Response kind={q.kind} options={page.data.options} top={null} compact /> : <div className="earn-wait" />}
      {!isDraftOwn(q) && <Link to="/questions/$" params={{ _splat: q.id }} className="earn-open">Open question</Link>}
    </div>
  )
}

// One pair at a time: read both, answer one question, the next pair comes in. "Not sure" never costs anything.
// `at` lives on the page, so switching tasks and back keeps the place (and the count of what is left).
function Pairs({ pairs, at, next, onVoted, toForms }: { pairs: PairTask[]; at: number; next: () => void; onVoted: () => void; toForms: () => void }) {
  const [diff, setDiff] = useState(false)
  const [chosen, setChosen] = useState<'same' | 'different' | null>(null)
  const vote = useMutation({
    mutationFn: (v: CurationVote) => api.vote(v),
    onSuccess: (_, v) => { setChosen(v.same ? 'same' : 'different'); onVoted() },
  })
  const pair = pairs[at]
  const busy = chosen !== null || vote.isPending
  const cast = (same: boolean) => { if (pair && !busy) vote.mutate({ questionA: pair.a.id, questionB: pair.b.id, same }) }
  const skip = () => { if (pair && !busy) next() }

  // the choice shows its tick for a moment, then the next pair comes in
  useEffect(() => {
    if (!chosen) return
    const t = setTimeout(() => { setChosen(null); next() }, 700)
    return () => clearTimeout(t)
  }, [chosen, next])

  // S, D and N answer from the keyboard, unless the visitor is typing somewhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target instanceof Element && e.target.closest('input, select, textarea')) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 's') cast(true)
      else if (e.key === 'd') cast(false)
      else if (e.key === 'n') skip()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  if (!pair) {
    return (
      <motion.div className="earn-done" {...swap} role="status">
        <span className="earn-done-mark" aria-hidden>✓</span>
        <div>
          <h3>{pairs.length ? 'All pairs checked for now.' : 'No pairs to check right now.'}</h3>
          <p className="muted">{pairs.length ? 'Thank you. Credits arrive once the votes are counted.' : 'New ones show up as the library grows.'}</p>
        </div>
        <button type="button" className="btn ghost sm" onClick={toForms}><span className="arrow">Answer a form</span></button>
      </motion.div>
    )
  }
  return (
    <div className="earn-work">
      <div className="earn-progress">
        <span>Pair {at + 1} of {pairs.length}</span>
        <span className="earn-bar" aria-hidden><motion.i initial={false} animate={{ width: `${(at / pairs.length) * 100}%` }} transition={{ duration: 0.5, ease: EASE }} /></span>
        <label className="earn-toggle">
          <input type="checkbox" checked={diff} onChange={e => setDiff(e.target.checked)} />
          <span>Highlight differences</span>
        </label>
      </div>
      <AnimatePresence mode="wait">
        <motion.article key={pairKey(pair)} className="earn-sheet" {...swap} aria-label={`Pair ${at + 1} of ${pairs.length}`}>
          <div className="earn-fold">
            <Side q={pair.a} label="A" other={pair.b} diff={diff} />
            <Side q={pair.b} label="B" other={pair.a} diff={diff} />
          </div>
          <footer className="earn-ask">
            <div className="earn-ask-q">
              <p>Do A and B ask the <em>same thing</em>?</p>
              <span className="earn-hint">The AI finds them {Math.round(pair.score * 100)}% alike. You decide.</span>
            </div>
            <div className="earn-choices" role="group" aria-label="Do A and B ask the same thing?">
              <button className={chosen === 'same' ? 'earn-choice same picked' : 'earn-choice same'} disabled={busy} onClick={() => cast(true)}>
                {chosen === 'same' ? '✓ Same' : 'Same'} <kbd>S</kbd>
              </button>
              <button className={chosen === 'different' ? 'earn-choice picked' : 'earn-choice'} disabled={busy} onClick={() => cast(false)}>
                {chosen === 'different' ? '✓ Different' : 'Different'} <kbd>D</kbd>
              </button>
              <button className="earn-skip" disabled={busy} onClick={skip}>Not sure <kbd>N</kbd></button>
            </div>
            {vote.isError && <Failed error={vote.error} signInTo="vote" />}
          </footer>
        </motion.article>
      </AnimatePresence>
    </div>
  )
}

function Forms({ forms }: { forms: FormToAnswer[] }) {
  if (!forms.length) return <p className="earn-empty">Nothing to answer right now. New forms show up here when students ask for respondents.</p>
  return (
    <ul className="earn-forms">
      {forms.map(f => (
        <li key={f.id} className="earn-form">
          <div className="earn-form-main">
            <h3>{f.title}</h3>
            <span>{f.nQuestions} questions · about {minutes(f)} min · Google Form</span>
          </div>
          <span className="earn-form-pay">+{f.creditsEach}</span>
          <a className="btn sm" href={f.responderUrl} target="_blank" rel="noreferrer">
            Answer <span aria-hidden="true">↗</span><span className="sr-only"> on Google Forms (opens in a new tab)</span>
          </a>
        </li>
      ))}
      <li className="earn-note">Careful answers earn the full amount. Credits arrive a few minutes after you submit.</li>
    </ul>
  )
}

// Switching tasks: the workspace slides toward the side of the card that was picked, through a soft blur.
const slide = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 36, filter: 'blur(6px)' }),
  center: { opacity: 1, x: 0, filter: 'blur(0px)', transition: { duration: 0.45, ease: EASE } },
  exit: (dir: number) => ({ opacity: 0, x: dir * -36, filter: 'blur(6px)', transition: { duration: 0.25, ease: EASE } }),
}
const ORDER: Task[] = ['pairs', 'forms']

// Earn: pick a task (each says what it pays and how long it takes), then do it in one calm workspace.
export function EarnPage() {
  const page = useQuery({ queryKey: ['earn'], queryFn: () => api.earn() })
  const [task, setTask] = useState<Task>('pairs')
  const [dir, setDir] = useState(1)
  const pick = (t: Task) => { setDir(ORDER.indexOf(t) >= ORDER.indexOf(task) ? 1 : -1); setTask(t) }
  const [pending, setPending] = useState(0)
  const [at, setAt] = useState(0)
  const next = useCallback(() => setAt(a => a + 1), [])
  return (
    <MotionConfig reducedMotion="user">
      <Show q={page} signInTo="earn credits">
        {p => {
          const tasks: { id: Task; title: string; pay: string; per: string; meta: string }[] = [
            { id: 'pairs', title: 'Check a pair', pay: '+1', per: 'per pair', meta: `about 20 s · ${Math.max(0, p.pairs.length - at)} waiting` },
            { id: 'forms', title: 'Answer a form', pay: `+${Math.max(0, ...p.forms.map(f => f.creditsEach))}`, per: 'per form', meta: `a few minutes · ${p.forms.length} open` },
          ]
          return (
            <div className="pg-earn">
              <header className="earn-head">
                <div>
                  <h1>Earn <em>credits</em></h1>
                  <p className="muted">Small tasks that keep the library useful. Each one tells you what it pays.</p>
                </div>
                <Link to="/profile" hash="credits" className="earn-balance" title="See your credit history">
                  <motion.b key={pending} initial={pending ? { scale: 1.25 } : false} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }}>{p.balance}</motion.b> credits
                  <AnimatePresence>
                    {pending > 0 && (
                      <motion.span key={pending} className="earn-pending" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                        +{pending} on the way
                      </motion.span>
                    )}
                  </AnimatePresence>
                </Link>
              </header>

              <div className="earn-tasks" role="tablist" aria-label="Ways to earn">
                {tasks.map(t => (
                  <button key={t.id} id={`earn-tab-${t.id}`} role="tab" aria-selected={task === t.id} aria-controls="earn-panel" className="earn-task" onClick={() => pick(t.id)}>
                    {task === t.id && <motion.span layoutId="earn-task-on" className="earn-task-on" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                    <span className="earn-task-title">{t.title}</span>
                    <span className="earn-task-pay"><b>{t.pay}</b> {t.per}</span>
                    <span className="earn-task-meta">{t.meta}</span>
                  </button>
                ))}
                <Link to="/upload" className="earn-task">
                  <span className="earn-task-title">Share your data <span aria-hidden>→</span></span>
                  <span className="earn-task-pay"><b>+15</b> per survey</span>
                  <span className="earn-task-meta">a CSV and its codebook</span>
                </Link>
              </div>

              <section id="earn-panel" role="tabpanel" aria-labelledby={`earn-tab-${task}`} className="earn-panel">
                <AnimatePresence mode="wait" custom={dir} initial={false}>
                  <motion.div key={task} custom={dir} variants={slide} initial="enter" animate="center" exit="exit">
                    {task === 'pairs'
                      ? <Pairs pairs={p.pairs} at={at} next={next} onVoted={() => setPending(n => n + 1)} toForms={() => pick('forms')} />
                      : <Forms forms={p.forms} />}
                  </motion.div>
                </AnimatePresence>
              </section>
            </div>
          )
        }}
      </Show>
    </MotionConfig>
  )
}
