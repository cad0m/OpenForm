// Real api client over contract/api.ts ROUTES. Not exercised until the api exists (set VITE_API to anything but "mock").
import { ROUTES, type ApiError, type OpenFormAPI } from '@contract/api'

// Thrown when the answer is not an ApiError, for example a proxy's HTML 502 page.
export interface ClientError { error: 'http_error'; status: number; message: string }

interface Request { query?: Record<string, string | number | undefined>; json?: unknown; form?: FormData }

async function call<T>(name: keyof typeof ROUTES, params: Record<string, string> = {}, req: Request = {}): Promise<T> {
  const route = ROUTES[name]
  // Ids are path-type parameters: a question id keeps its "/", each part is encoded.
  let url = route.path.replace(/\{(\w+)\}/g, (_, key: string) => params[key].split('/').map(encodeURIComponent).join('/'))
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(req.query ?? {})) if (value !== undefined && value !== '') query.set(key, String(value))
  if (query.size) url += '?' + query

  const res = await fetch(url, {
    method: route.method,
    credentials: 'include',
    headers: req.json === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: req.form ?? (req.json === undefined ? undefined : JSON.stringify(req.json)),
  })
  const text = await res.text()
  let body: unknown
  try { body = text ? JSON.parse(text) : undefined } catch { body = undefined }
  if (!res.ok) {
    if (body && typeof body === 'object' && 'error' in body) throw body as ApiError
    throw { error: 'http_error', status: res.status, message: text.slice(0, 200) || res.statusText } satisfies ClientError
  }
  return body as T // an empty body gives undefined
}

export const http: OpenFormAPI = {
  // The api redirects to Google and back to `next` (it checks that next is a same-site path).
  signIn: returnTo => location.assign(ROUTES.signIn.path + (returnTo ? '?next=' + encodeURIComponent(returnTo) : '')),
  signOut: () => call('signOut'),
  me: () => call('me'),
  saveSettings: settings => call('saveSettings', {}, { json: settings }),
  markNoticesSeen: () => call('markNoticesSeen'),
  home: () => call('home'),
  search: p => call('search', {}, { query: { q: p.q, tab: p.tab, source: p.source, kind: p.kind, dataLevel: p.dataLevel, page: p.page } }),
  getQuestion: id => call('getQuestion', { id }),
  getSurvey: id => call('getSurvey', { id }),
  compare: (a, b) => call('compare', {}, { query: { a, b } }),
  wallet: () => call('wallet'),
  download: id => call('download', { id }),
  createUpload: input => {
    const form = new FormData()
    form.set('csv', input.csv)
    if (input.codebook) form.set('codebook', input.codebook)
    form.set('title', input.title)
    if (input.description) form.set('description', input.description)
    form.set('consent', 'true')
    return call('createUpload', {}, { form })
  },
  listUploads: () => call('listUploads'),
  getUpload: id => call('getUpload', { id }),
  saveMapping: (id, mapping) => call('saveMapping', { id }, { json: mapping }),
  reviewPrivacy: (id, column, action) => call('reviewPrivacy', { id, column }, { json: { action } }),
  publishUpload: id => call('publishUpload', { id }),
  createForm: title => call('createForm', {}, { json: { title } }),
  listForms: () => call('listForms'),
  getForm: id => call('getForm', { id }),
  setFormQuestions: (id, questionIds, version) => call('setFormQuestions', { id }, { json: { questionIds, version } }),
  addFormQuestions: (id, questionIds) => call('addFormQuestions', { id }, { json: { questionIds } }),
  saveOwnQuestion: (formId, question) => call('saveOwnQuestion', { id: formId }, { json: question }),
  createGoogleForm: (id, publishToLibrary) => call('createGoogleForm', { id }, { json: { publishToLibrary } }),
  requestRespondents: (id, request) => call('requestRespondents', { id }, { json: request }),
  closeRequest: id => call('closeRequest', { id }),
  publishForm: id => call('publishForm', { id }),
  earn: () => call('earn'),
  vote: vote => call('vote', {}, { json: vote }),
}
