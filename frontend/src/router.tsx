import { useQuery } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, useLocation } from '@tanstack/react-router'
import type { DataLevel, Kind } from '@contract/api'
import { api } from './api'
import { ComparePage } from './pages/compare'
import { EarnPage } from './pages/earn'
import { LandingPage } from './pages/landing'
import { FormBuilderPage } from './pages/form-builder'
import { FormsPage } from './pages/forms'
import { QuestionPage } from './pages/question'
import { RequestPage } from './pages/request'
import { SearchPage } from './pages/search'
import { SignInPage } from './pages/signin'
import { SurveyPage } from './pages/survey'
import { ProfilePage } from './pages/profile'
import { UploadPage, UploadReviewPage } from './pages/upload'

function Layout() {
  const path = useLocation({ select: l => l.pathname })
  const landing = path === '/' // the landing page draws its own header
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  const user = me.data?.signedIn ? me.data : null // an error on `me` counts as signed out
  // The survey being built ("+ Add" fills it): the remembered target, else the newest draft.
  const forms = useQuery({ queryKey: ['forms'], queryFn: () => api.listForms(), enabled: !!user })
  const drafts = forms.data?.filter(f => f.status === 'draft') ?? []
  const draft = drafts.find(d => d.id === localStorage.getItem('addTarget')) ?? drafts[0]
  if (landing) return <Outlet />
  return (
    <>
      <header className="topbar">
        <div className="container"><div>
          <Link to="/" className="brand"><span className="brand-mark" aria-hidden />OpenForm</Link>
          <nav className="nav" aria-label="Main">
            <Link to="/search" search={{ q: '' }} activeOptions={{ exact: true, includeSearch: false }}>Search</Link>
            <Link to="/forms">Build a survey</Link>
            <Link to="/upload">Share data</Link>
            <Link to="/earn">Earn</Link>
          </nav>
          <div className="account">
            {user ? (
              <>
                {draft && <Link to="/forms/$id" params={{ id: draft.id }} className="basket" title={draft.title}>My survey <b>{draft.nQuestions}</b></Link>}
                <Link to="/profile" hash="credits" className="tag"><span className="dot" style={{ color: 'var(--accent)' }} />{user.balance} credits</Link>
                <Link to="/profile" className="btn sm account-btn">
                  {user.name.split(' ')[0]}
                  {user.notices.some(n => !n.read) && <span className="notice-dot" aria-label="New notices" />}
                </Link>
              </>
            ) : !me.isPending && path !== '/signin' && (
              <button className="btn sm" onClick={() => api.signIn(location.pathname + location.search)}>Sign in</button>
            )}
          </div>
        </div></div>
      </header>
      <main className="page">
        <div className="container">
          <Outlet />
        </div>
      </main>
      <footer className="footer">
        <div className="container">
          <span>OpenForm · a library of surveys, at the question level.</span>
          <span>Local demo · data shown from contract examples</span>
        </div>
      </footer>
    </>
  )
}

function NotFound() {
  return (
    <div className="stack">
      <span className="eyebrow">404</span>
      <h1>Page not found.</h1>
      <p className="lede">This address does not match any page.</p>
      <div><Link to="/search" search={{ q: '' }} className="btn"><span className="arrow">Back to search</span></Link></div>
    </div>
  )
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const KINDS: Kind[] = ['single', 'multi', 'numeric', 'text', 'date']
const LEVELS: DataLevel[] = ['rows', 'counts', 'none']

// Search: q, plus the optional tab, filters and page (optional, so links that only set q stay valid).
type SearchState = { q: string; tab?: 'surveys'; source?: string; kind?: Kind; dataLevel?: DataLevel; page?: number }
const searchState = (s: Record<string, unknown>): SearchState => ({
  q: text(s.q),
  tab: s.tab === 'surveys' ? 'surveys' : undefined,
  source: text(s.source) || undefined,
  kind: KINDS.find(k => k === s.kind),
  dataLevel: LEVELS.find(l => l === s.dataLevel),
  page: Number(s.page) > 1 ? Number(s.page) : undefined,
})

const root = createRootRoute({ component: Layout, notFoundComponent: NotFound })
const routes = [
  createRoute({ getParentRoute: () => root, path: '/', component: LandingPage }),
  createRoute({ getParentRoute: () => root, path: '/search', component: SearchPage, validateSearch: searchState }),
  // Catch-all: a question id contains "/" (ess:11/trstplc).
  createRoute({ getParentRoute: () => root, path: '/questions/$', component: QuestionPage }),
  createRoute({ getParentRoute: () => root, path: '/surveys/$id', component: SurveyPage }),
  createRoute({ getParentRoute: () => root, path: '/compare', component: ComparePage, validateSearch: s => ({ a: text(s.a), b: text(s.b) }) }),
  createRoute({ getParentRoute: () => root, path: '/upload', component: UploadPage }),
  createRoute({ getParentRoute: () => root, path: '/upload/$id', component: UploadReviewPage }),
  createRoute({ getParentRoute: () => root, path: '/forms', component: FormsPage }),
  // q: the topic that seeds the question suggestions of a draft.
  createRoute({ getParentRoute: () => root, path: '/forms/$id', component: FormBuilderPage, validateSearch: (s): { q?: string } => ({ q: text(s.q) || undefined }) }),
  createRoute({ getParentRoute: () => root, path: '/forms/$id/request', component: RequestPage }),
  createRoute({ getParentRoute: () => root, path: '/earn', component: EarnPage }),
  createRoute({ getParentRoute: () => root, path: '/profile', component: ProfilePage }),
  // The old credits page is now the Credits section of the profile.
  createRoute({ getParentRoute: () => root, path: '/wallet', beforeLoad: () => { throw redirect({ to: '/profile', hash: 'credits' }) } }),
  createRoute({ getParentRoute: () => root, path: '/signin', component: SignInPage }),
  // The landing page lived here before it became the home page.
  createRoute({ getParentRoute: () => root, path: '/welcome', beforeLoad: () => { throw redirect({ to: '/' }) } }),
]

export const router = createRouter({ routeTree: root.addChildren(routes) })

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}
