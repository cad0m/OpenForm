import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import type { FormPage } from '@contract/api'
import { api } from '../api'
import { CountUp, Failed, Ring, Show } from './common'
import { EASE } from './landing-motion'
import './request.css'

const route = getRouteApi('/forms/$id/request')
const credits = (k: number) => `${k.toLocaleString('en')} credit${k === 1 ? '' : 's'}`
const rise = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: EASE } }

// The owner pays n × credits up front; unused credits come back when the request closes.
export function RequestPage() {
  const { id } = route.useParams()
  const page = useQuery({ queryKey: ['form', id], queryFn: () => api.getForm(id) })
  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-request">
        <Link to="/forms/$id" params={{ id }} className="back">← Back to your survey</Link>
        <Show q={page} signInTo="build a survey">
          {({ form }) => (
            <>
              <motion.header className="rq-head" {...rise}>
                <h1>Get answers, <em>pay only for good ones.</em></h1>
                <p className="muted">For <b>{form.title}</b>. Your form is listed on Earn; answers that fail the quality check cost you nothing.</p>
              </motion.header>
              <div className="rq-layout">
                {form.status === 'draft' ? <NotLive id={id} /> : form.requestStatus === 'open' ? <Current form={form} /> : <NewRequest form={form} />}
                <HowItWorks />
              </div>
            </>
          )}
        </Show>
      </div>
    </MotionConfig>
  )
}

function NotLive({ id }: { id: string }) {
  return (
    <motion.section className="rq-paper" {...rise}>
      <span className="eyebrow">Not live yet</span>
      <h2>Create the Google Form first</h2>
      <p className="muted">People answer on Google Forms, so your survey needs a live form before you can ask for answers.</p>
      <div><Link to="/forms/$id" params={{ id }} className="btn rq-go"><span className="arrow">Go to the survey builder</span></Link></div>
    </motion.section>
  )
}

function useRefresh(id: string) {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: ['form', id] })
    client.invalidateQueries({ queryKey: ['me'] }) // the balance in the top bar
    client.invalidateQueries({ queryKey: ['forms'] })
  }
}

// A number you set with − and +, or by typing; never below 1.
function Stepper({ label, hint, value, set, max }: { label: string; hint: string; value: number; set: (n: number) => void; max: number }) {
  return (
    <div className="rq-stepper">
      <span className="rq-stepper-label">{label}<span>{hint}</span></span>
      <div className="rq-stepper-box">
        <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= 1} onClick={() => set(value - 1)}>−</button>
        <input type="number" inputMode="numeric" min={1} max={max} step={1} required aria-label={label} value={value || ''}
          onChange={e => set(Math.min(max, Math.max(0, Math.floor(Number(e.target.value) || 0))))} />
        <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => set(value + 1)}>+</button>
      </div>
    </div>
  )
}

// The numbers of a request as a receipt, so the visitor sees what is held before they confirm.
function NewRequest({ form }: { form: FormPage['form'] }) {
  const [n, setN] = useState(10)
  const [c, setC] = useState(1)
  const cost = n * c
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  const balance = me.data?.signedIn ? me.data.balance : null
  const short = balance !== null && cost > balance ? cost - balance : 0
  const refresh = useRefresh(form.id)
  const request = useMutation({ mutationFn: () => api.requestRespondents(form.id, { nWanted: n, creditsEach: c }), onSuccess: refresh })
  const ready = cost > 0 && !short && !request.isPending

  return (
    <motion.form className="rq-paper" aria-labelledby="new-title" {...rise} onSubmit={e => { e.preventDefault(); if (ready) request.mutate() }}>
      {form.requestStatus === 'closed' && <p className="rq-last">Your last request closed with {form.nPaid} of {form.nWanted} answers paid.</p>}
      <h2 id="new-title">New request</h2>
      <div className="rq-inputs">
        <Stepper label="Answers wanted" hint="How many people should answer" value={n} set={setN} max={500} />
        <Stepper label="Credits per answer" hint="What each good answer pays" value={c} set={setC} max={20} />
      </div>

      <dl className="rq-receipt" id="receipt">
        <div><dt>{n} answer{n === 1 ? '' : 's'} × {credits(c)}</dt><dd>{credits(cost)}</dd></div>
        {balance !== null && <div><dt>Your balance</dt><dd>{credits(balance)}</dd></div>}
        {balance !== null && !short && <div><dt>Left after</dt><dd>{credits(balance - cost)}</dd></div>}
        <div className="total">
          <dt>Held now</dt>
          <dd><AnimatePresence mode="popLayout" initial={false}><motion.b key={cost} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>{cost.toLocaleString('en')}</motion.b></AnimatePresence> credits</dd>
        </div>
      </dl>
      {cost === 0 && <p className="rq-warn">Enter whole numbers of 1 or more.</p>}
      {short > 0 && (
        <p className="rq-short" role="alert">
          You need {credits(short)} more. Earn them by <Link to="/earn">checking pairs or answering forms</Link>, or by <Link to="/upload">sharing data</Link>.
        </p>
      )}

      <button className="btn rq-go" disabled={!ready} aria-describedby="receipt">{request.isPending ? 'Opening…' : `Open the request · hold ${credits(cost)}`}</button>
      <p className="muted small">Unused credits come back when you close the request.</p>
      {request.isSuccess && <p className="success" role="status">Request open. {credits(cost)} held.</p>}
      {request.isError && <Failed error={request.error} signInTo="request respondents" />}
    </motion.form>
  )
}

function Current({ form }: { form: FormPage['form'] }) {
  const refresh = useRefresh(form.id)
  const close = useMutation({ mutationFn: () => api.closeRequest(form.id), onSuccess: refresh })
  const left = Math.max(form.nWanted - form.nPaid, 0) * form.creditsEach
  const share = form.nWanted ? form.nPaid / form.nWanted : 0
  return (
    <motion.section className="rq-paper" aria-labelledby="open-title" {...rise}>
      <span className="rq-live"><span aria-hidden />Request open</span>
      <div className="rq-open">
        <Ring share={share}><b><CountUp value={form.nPaid} /></b><small>of {form.nWanted}</small></Ring>
        <h2 id="open-title" className="rq-count">answers paid<span>{Math.round(share * 100)}% of the way there</span></h2>
      </div>
      <dl className="rq-receipt">
        <div><dt>Held</dt><dd>{credits(form.nWanted * form.creditsEach)}</dd></div>
        <div><dt>Paid to respondents</dt><dd>{credits(form.nPaid * form.creditsEach)}</dd></div>
        <div className="total"><dt>Back to you if you close now</dt><dd><b>{left.toLocaleString('en')}</b> credits</dd></div>
      </dl>
      <p className="muted small">Each answer pays {credits(form.creditsEach)} if it passes the quality check.</p>
      <button className="btn ghost" disabled={close.isPending} onClick={() => close.mutate()}>{close.isPending ? 'Closing…' : 'Close the request'}</button>
      <p className="muted small">No new answers are paid after this. You can open a new request later.</p>
      {close.isSuccess && <p className="success" role="status">Request closed. {credits(left)} returned to your balance.</p>}
      {close.isError && <Failed error={close.error} signInTo="close the request" />}
    </motion.section>
  )
}

function HowItWorks() {
  return (
    <aside className="rq-how" aria-labelledby="how-title">
      <span className="eyebrow" id="how-title">How paying works</span>
      <ol>
        <li><b>Held.</b> The total is set aside from your balance when you open the request.</li>
        <li><b>Paid.</b> Your form is listed on Earn. Each answer that passes the quality check pays its respondent.</li>
        <li><b>Returned.</b> Close the request any time. Unused credits come back to you.</li>
      </ol>
    </aside>
  )
}
