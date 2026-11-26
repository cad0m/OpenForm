import { useMutation, useQuery } from '@tanstack/react-query'
import type { CurationVote } from '@contract/api'
import { api } from '../api'
import { Failed, PageHead, QuestionLink, Show } from './common'

export function EarnPage() {
  const page = useQuery({ queryKey: ['earn'], queryFn: () => api.earn() })
  const vote = useMutation({ mutationFn: (v: CurationVote) => api.vote(v) })
  return (
    <Show q={page} signInTo="earn credits">
      {p => (
        <>
          <PageHead eyebrow={`Earn · balance ${p.balance} credits`} title={<>Help others, <em>earn credits.</em></>}
            lede="Answer other students’ forms carefully, or tell us whether two questions mean the same thing." />

          <section className="stack">
            <span className="eyebrow">Answer a form</span>
            {p.forms.length === 0 && <p className="muted">Nothing to answer right now.</p>}
            <div className="grid-2">
              {p.forms.map(f => (
                <a key={f.id} href={f.responderUrl} className="card link">
                  <span className="tag" style={{ justifySelf: 'start' }}>up to {f.creditsEach} credits</span>
                  <span className="card-title">{f.title}</span>
                  <span className="muted small">{f.nQuestions} questions · paid by answer quality</span>
                  <span className="small arrow">Answer on Google Forms</span>
                </a>
              ))}
            </div>
          </section>

          <section className="section stack">
            <span className="eyebrow">Same or not?</span>
            {p.pairs.length === 0 && <p className="muted">No pairs to check.</p>}
            {p.pairs.map(pair => (
              <div key={pair.a.id + pair.b.id} className="card stack">
                <div className="grid-2">
                  <div className="stack" style={{ gap: '0.4rem' }}><span className="muted small">{pair.a.survey.title}</span><QuestionLink q={pair.a} /></div>
                  <div className="stack" style={{ gap: '0.4rem' }}><span className="muted small">{pair.b.survey.title}</span><QuestionLink q={pair.b} /></div>
                </div>
                <hr className="divider" style={{ margin: 0 }} />
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="tag">{Math.round(pair.score * 100)}% similar by meaning</span>
                  <span className="row">
                    <button className="btn sm" onClick={() => vote.mutate({ questionA: pair.a.id, questionB: pair.b.id, same: true })}>Same question</button>
                    <button className="btn ghost sm" onClick={() => vote.mutate({ questionA: pair.a.id, questionB: pair.b.id, same: false })}>Not the same</button>
                  </span>
                </div>
              </div>
            ))}
            {vote.isError && <Failed error={vote.error} />}
            {vote.isSuccess && <p className="success">Vote saved. +1 credit once counted.</p>}
          </section>
        </>
      )}
    </Show>
  )
}
