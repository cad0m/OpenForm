import { useQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import { api } from '../api'
import { Show } from './common'

// Signed in, this page is the profile; signed out, one Google button (sign-in is Google only).
export function SignInPage() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  return (
    <Show q={me}>
      {m => m.signedIn ? <Navigate to="/profile" /> : (
        <div className="card stack" style={{ maxWidth: '36rem', padding: 'clamp(1.75rem, 1.25rem + 2vw, 3rem)' }}>
          <span className="eyebrow">Sign in</span>
          <h1>Start with <em>20 credits.</em></h1>
          <p className="lede">Download data, share your surveys and earn credits. We only ask Google for your name and email.</p>
          <div><button className="btn accent" onClick={() => api.signIn('/profile')}>Continue with Google</button></div>
        </div>
      )}
    </Show>
  )
}
