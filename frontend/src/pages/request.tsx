import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { api } from '../api'
import { Failed, PageHead, Show } from './common'

const route = getRouteApi('/forms/$id/request')

// The owner pays n × credits up front; unused credits come back when the request closes.
export function RequestPage() {
  const { id } = route.useParams()
  const [n, setN] = useState(10)
  const [each, setEach] = useState(1)
  const page = useQuery({ queryKey: ['form', id], queryFn: () => api.getForm(id) })
  const request = useMutation({ mutationFn: () => api.requestRespondents(id, { nWanted: n, creditsEach: each }) })
  const close = useMutation({ mutationFn: () => api.closeRequest(id) })
  return (
    <Show q={page} signInTo="build a survey">
      {({ form }) => (
        <>
          <PageHead eyebrow={`Respondents · ${form.title}`} title={<>Pay for answers, <em>only good ones.</em></>}
            lede="Credits are held now. Each answer pays its respondent by quality; whatever is left comes back when the request closes." />
          <div className="split">
            <form className="card stack" onSubmit={e => { e.preventDefault(); request.mutate() }}>
              <span className="eyebrow">New request</span>
              <div className="grid-2">
                <label className="field">Answers wanted<input type="number" min={1} value={n} onChange={e => setN(Number(e.target.value))} /></label>
                <label className="field">Credits per answer<input type="number" min={1} value={each} onChange={e => setEach(Number(e.target.value))} /></label>
              </div>
              <hr className="divider" />
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">Held from your balance now</span>
                <span className="num" style={{ fontSize: '2.5rem' }}>{n * each} <span className="muted" style={{ fontSize: '0.45em' }}>credits</span></span>
              </div>
              <button className="btn accent">Open the request</button>
              {request.isSuccess && <p className="success">Request open.</p>}
              {request.isError && <Failed error={request.error} />}
            </form>
            <aside className="card soft stack">
              <span className="eyebrow">Current request</span>
              {form.requestStatus === 'none' ? <p className="muted">No request yet.</p> : (
                <>
                  <p className="num" style={{ fontSize: '2.5rem' }}>{form.nPaid} / {form.nWanted}</p>
                  <p className="muted small">answers paid · {form.creditsEach} credits each · {form.requestStatus}</p>
                </>
              )}
              <button className="btn ghost" onClick={() => close.mutate()}>Close and get the rest back</button>
              {close.isSuccess && <p className="success">Request closed.</p>}
              {close.isError && <Failed error={close.error} />}
              <Link to="/forms/$id" params={{ id }} className="small arrow">Back to the form</Link>
            </aside>
          </div>
        </>
      )}
    </Show>
  )
}
