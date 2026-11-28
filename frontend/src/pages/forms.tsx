import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { motion, MotionConfig } from 'motion/react'
import type { FormSummary } from '@contract/api'
import { api } from '../api'
import { Failed, Show } from './common'
import { EASE } from './landing-motion'
import './forms.css'

export const STEPS = ['Name your topic', 'Pick questions', 'Create the Google Form', 'Get answers']
const MAX_DRAFTS = 10

const STATUS = { draft: 'Draft', published: 'Live', closed: 'Closed' }
// How many of the four steps a survey has done, and what comes next.
const done = (f: FormSummary) => (f.status === 'draft' ? (f.nQuestions ? 2 : 1) : f.requestStatus === 'closed' || f.status === 'closed' ? 4 : 3)
const next = (f: FormSummary) =>
  f.status === 'draft' ? (f.nQuestions ? 'Next: create the Google Form' : 'Next: pick questions')
  : f.status === 'closed' ? 'No longer taking answers'
  : f.requestStatus === 'open' ? 'Finding respondents'
  : 'Next: request respondents'
const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const rise = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } } }

// One survey as a sheet: its stamp, its title, how far it got, and the next thing to do.
function Sheet({ f }: { f: FormSummary }) {
  const steps = done(f)
  return (
    <motion.li variants={rise}>
      <Link to="/forms/$id" params={{ id: f.id }} className={`fm-sheet ${f.status}`}>
        <span className={`fm-stamp ${f.status}`}>{STATUS[f.status]}</span>
        <span className="fm-title">{f.title}</span>
        <span className="fm-meta">{f.nQuestions} question{f.nQuestions === 1 ? '' : 's'} · started {date(f.createdAt)}</span>
        {/* a tiny ruled preview: one line per question, up to five */}
        <span className="fm-lines" aria-hidden>
          {f.nQuestions ? Array.from({ length: Math.min(f.nQuestions, 5) }, (_, i) => <i key={i}><b>{i + 1}</b></i>) : <em>No questions yet</em>}
        </span>
        <span className="fm-stage">{steps >= STEPS.length ? 'All steps done' : `Step ${steps + 1} of ${STEPS.length} · ${STEPS[steps]}`}</span>
        <span className="fm-dots" aria-label={`${steps} of ${STEPS.length} steps done`}>
          {STEPS.map((s, i) => <motion.i key={s} className={i < steps ? 'on' : undefined} title={s}
            initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, ease: EASE, delay: 0.25 + i * 0.08 }} />)}
        </span>
        <span className="fm-next">{next(f)} <span aria-hidden>→</span></span>
      </Link>
    </motion.li>
  )
}

export function FormsPage() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms() })
  const create = useMutation({
    mutationFn: (title: string) => api.createForm(title),
    // The topic seeds the question suggestions in the builder.
    onSuccess: (f, title) => {
      client.invalidateQueries({ queryKey: ['forms'] })
      navigate({ to: '/forms/$id', params: { id: f.id }, search: { q: title } })
    },
  })
  const signedOut = (forms.error as { error?: string } | null)?.error === 'not_signed_in'
  const drafts = forms.data?.filter(f => f.status === 'draft') ?? []
  const full = drafts.length >= MAX_DRAFTS

  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-forms">
        <motion.header className="fm-head" initial="hidden" animate="show" variants={rise}>
          <h1>Build a <em>survey</em></h1>
          <p className="muted">Start from questions that already worked in real surveys, then send them as a Google Form.</p>
        </motion.header>

        {signedOut ? <Failed error={forms.error} signInTo="build a survey" /> : (
          <>
            <motion.form className="fm-start" initial="hidden" animate="show" variants={rise}
              onSubmit={e => { e.preventDefault(); create.mutate(String(new FormData(e.currentTarget).get('title') ?? '').trim()) }}>
              <label htmlFor="fm-topic" className="fm-label">What is your survey about?</label>
              <div className="prompt">
                <input id="fm-topic" name="title" placeholder="e.g. Exam stress and sleep" required maxLength={120} aria-describedby="fm-hint" disabled={full} />
                <button className="btn accent" disabled={create.isPending || full}>{create.isPending ? 'Starting…' : 'Start survey'}</button>
              </div>
              <p id="fm-hint" className="muted small">
                {full ? `You have ${MAX_DRAFTS} drafts, the most you can keep. Create the Google Form for one of them to start another.`
                  : 'The topic names the survey and guides the questions we suggest.'}
              </p>
              {create.isError && <Failed error={create.error} signInTo="build a survey" />}
              <ol className="fm-journey" aria-label="How it works">
                {STEPS.map((s, i) => <li key={s}><b>{i + 1}</b>{s}</li>)}
              </ol>
            </motion.form>

            <section aria-labelledby="fm-yours" className="fm-yours">
              <h2 id="fm-yours">Your surveys</h2>
              <Show q={forms} signInTo="build a survey">
                {list => list.length === 0 ? (
                  <div className="fm-empty">
                    <p><b>No surveys yet.</b></p>
                    <p className="muted">Name a topic above to start your first one.</p>
                  </div>
                ) : (
                  <motion.ul className="fm-sheets" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }}>
                    {[...drafts, ...list.filter(f => f.status !== 'draft')].map(f => <Sheet key={f.id} f={f} />)}
                  </motion.ul>
                )}
              </Show>
            </section>
          </>
        )}
      </div>
    </MotionConfig>
  )
}
