// Fake api: calls answer with their file from contract/examples/ (ids and inputs are ignored), except the
// user's draft surveys below, which behave like the api would (limits, versions, publish state).
// The examples are proved correct by `npm run check:examples`, so the casts below hide nothing.
// ?mockError=<code> makes every call fail with errors/<code>.json until ?mockError=off.
// Both are read when a call runs, so they take effect on a page load or when a new page fetches.
import type {
  ComparePage, DownloadLink, EarnPage, ErrorCode, FormList, FormPage, FormQuestionsResult, FormSummary, GoogleFormLink,
  Home, Me, NewUpload, OpenFormAPI, QuestionPage, QuestionRef, SearchResult, Settings, SurveyPage, UploadList, UploadPage,
  WalletPage,
} from '@contract/api'
import compare from '@contract/examples/compare.json'
import createForm from '@contract/examples/createForm.json'
import createGoogleForm from '@contract/examples/createGoogleForm.json'
import createUpload from '@contract/examples/createUpload.json'
import download from '@contract/examples/download.json'
import earn from '@contract/examples/earn.json'
import getForm from '@contract/examples/getForm.json'
import getQuestion from '@contract/examples/getQuestion.json'
import getSurvey from '@contract/examples/getSurvey.json'
import getUpload from '@contract/examples/getUpload.json'
import home from '@contract/examples/home.json'
import listForms from '@contract/examples/listForms.json'
import listUploads from '@contract/examples/listUploads.json'
import me from '@contract/examples/me.json'
import meSignedOut from '@contract/examples/me_signed_out.json'
import search from '@contract/examples/search.json'
import wallet from '@contract/examples/wallet.json'
import demoAnswers from './demo-answers.json'
import conflict from '@contract/examples/errors/conflict.json'
import invalidInput from '@contract/examples/errors/invalid_input.json'
import invalidUpload from '@contract/examples/errors/invalid_upload.json'
import noRows from '@contract/examples/errors/no_rows.json'
import notEnoughCredits from '@contract/examples/errors/not_enough_credits.json'
import notFound from '@contract/examples/errors/not_found.json'
import notReady from '@contract/examples/errors/not_ready.json'
import notSignedIn from '@contract/examples/errors/not_signed_in.json'

const errors: Record<ErrorCode, unknown> = {
  conflict, invalid_input: invalidInput, invalid_upload: invalidUpload, no_rows: noRows,
  not_enough_credits: notEnoughCredits, not_found: notFound, not_ready: notReady, not_signed_in: notSignedIn,
}

function mockError(): ErrorCode | null {
  const asked = new URLSearchParams(location.search).get('mockError')
  if (asked === 'off') sessionStorage.removeItem('mockError')
  else if (asked) sessionStorage.setItem('mockError', asked in errors ? asked : 'invalid_input') // unknown code → invalid_input
  return sessionStorage.getItem('mockError') as ErrorCode | null
}

const wait = () => new Promise(r => setTimeout(r, 300)) // so the loading text is visible
async function answer<T>(data: unknown): Promise<T> {
  await wait()
  const code = mockError()
  if (code) throw errors[code]
  return data as T
}
async function fail(code: ErrorCode): Promise<never> {
  await wait()
  throw errors[code]
}
const nothing = () => answer<void>(undefined)
const read = <T>(store: Storage, key: string, fallback: T): T => JSON.parse(store.getItem(key) ?? 'null') ?? fallback
const write = (store: Storage, key: string, value: unknown) => store.setItem(key, JSON.stringify(value))

// ---------- draft surveys: in localStorage, so every tab sees the same drafts and versions ----------

type Draft = FormPage & { own: QuestionRef[]; doneAt?: number }
const examples = getForm as FormPage
const loadDrafts = (): Draft[] => read(localStorage, 'mockDrafts', [])
const saveDrafts = (drafts: Draft[]) => write(localStorage, 'mockDrafts', drafts)
const findDraft = (id: string) => loadDrafts().find(d => d.form.id === id)
function update(draft: Draft) {
  saveDrafts(loadDrafts().map(d => (d.form.id === draft.form.id ? draft : d)))
}
// A publish run takes 2 s here, so the page can show "running" before "done".
function current(d: Draft): Draft {
  if (d.form.publish.state === 'running' && Date.now() > (d.doneAt ?? 0)) {
    d.form.publish = { state: 'done', reason: null }
    d.form.surveyId = d.form.id
    update(d)
  }
  return d
}

const refs = [
  ...(search as SearchResult).groups.flatMap(g => g.questions), ...examples.questions,
  ...(getQuestion as QuestionPage).similar.map(s => s.question), ...(getQuestion as QuestionPage).sameWording,
  ...(getSurvey as SurveyPage).sections.flatMap(s => s.questions),
  ...(compare as ComparePage).shared.flatMap(s => [s.a, s.b]), ...(earn as EarnPage).pairs.flatMap(p => [p.a, p.b]),
]
const known = new Map(refs.map(q => [q.id, q]))
const lookup = (id: string) => known.get(id) ?? loadDrafts().flatMap(d => d.own).find(q => q.id === id)

function setList(d: Draft, list: QuestionRef[], added: number): FormQuestionsResult {
  d.questions = list
  d.form.nQuestions = list.length
  d.form.version += 1
  update(d)
  return { version: d.form.version, added }
}

// The demo survey (real ESS round 11 questions in getSurvey.json) answers with each question's own options and
// counts; any other id gets the getQuestion example. Built from Silver by a one-off script, not kept in sync.
type DemoAnswer = Pick<QuestionPage, 'question' | 'options' | 'distributions'>
function questionMock(id: string): QuestionPage {
  const demo = (demoAnswers as Record<string, DemoAnswer>)[id]
  const example = getQuestion as QuestionPage
  if (!demo || id === example.question.id) return example
  return { ...example, ...demo, survey: (getSurvey as SurveyPage).survey, sameWording: [], similar: [] }
}

// ---------- search: filters and pages the example questions, 2 per page ----------

function searchMock(p: Parameters<OpenFormAPI['search']>[0]): SearchResult {
  const all = (search as SearchResult).groups.flatMap(g => g.questions)
  const keep = all.filter(q => (!p.source || q.survey.source === p.source) && (!p.kind || q.kind === p.kind)
    && (!p.dataLevel || q.survey.dataLevel === p.dataLevel))
  const size = 10, pages = Math.max(1, Math.ceil(keep.length / size)), page = Math.min(Math.max(p.page, 1), pages)
  const shown = keep.slice((page - 1) * size, page * size)
  const groups = [...new Set(shown.map(q => q.survey.id))].map(id => ({ survey: shown.find(q => q.survey.id === id)!.survey, questions: shown.filter(q => q.survey.id === id) }))
  const surveys = (search as SearchResult).surveys.filter(s => (!p.source || s.source === p.source) && (!p.dataLevel || s.dataLevel === p.dataLevel))
  const count = (key: (q: QuestionRef) => string) =>
    [...keep.reduce((m, q) => m.set(key(q), (m.get(key(q)) ?? 0) + 1), new Map<string, number>())].map(([value, n]) => ({ value, count: n }))
  return {
    q: p.q, tab: p.tab, groups, surveys, total: keep.length, page, pages,
    facets: { source: count(q => q.survey.source), kind: count(q => q.kind), dataLevel: count(q => q.survey.dataLevel) },
  }
}

// ---------- the api ----------

const mockApi: OpenFormAPI = {
  // Sign-in is a redirect in the real api; here a flag in sessionStorage switches between the two `me` examples.
  signIn: returnTo => { sessionStorage.removeItem('mockSignedOut'); location.assign(returnTo ?? '/') },
  signOut: () => { sessionStorage.setItem('mockSignedOut', '1'); return nothing() },
  me: () => {
    if (sessionStorage.getItem('mockSignedOut')) return answer<Me>(meSignedOut)
    const settings = read<Settings>(sessionStorage, 'mockSettings', (me as Extract<Me, { signedIn: true }>).settings)
    const seen = sessionStorage.getItem('mockNoticesSeen') !== null
    const notices = (me as Extract<Me, { signedIn: true }>).notices.filter(n => settings.notices[n.type]).map(n => ({ ...n, read: n.read || seen }))
    return answer<Me>({ ...me, settings, notices })
  },
  saveSettings: settings => { write(sessionStorage, 'mockSettings', settings); return nothing() },
  markNoticesSeen: () => { sessionStorage.setItem('mockNoticesSeen', '1'); return nothing() },
  home: () => answer<Home>(home),
  search: p => answer<SearchResult>(searchMock(p)),
  getQuestion: id => answer<QuestionPage>(questionMock(id)),
  getSurvey: () => answer<SurveyPage>(getSurvey),
  compare: () => answer<ComparePage>(compare),
  wallet: () => answer<WalletPage>(wallet),
  download: () => answer<DownloadLink>(download),
  createUpload: () => answer<NewUpload>(createUpload),
  listUploads: () => answer<UploadList>(listUploads),
  getUpload: () => answer<UploadPage>(getUpload),
  saveMapping: nothing,
  reviewPrivacy: nothing,
  publishUpload: nothing,
  createForm: title => {
    const drafts = loadDrafts()
    if (drafts.filter(d => d.form.status === 'draft').length >= 10) return fail('invalid_input')
    const form = { ...createForm, id: `frm:${crypto.randomUUID()}`, title, createdAt: new Date().toISOString() } as FormSummary
    saveDrafts([{
      form: { ...form, responderUrl: null, publishToLibrary: false, nWanted: 0, creditsEach: 0, nPaid: 0, version: 1,
        publish: { state: 'blocked', reason: 'Create the Google Form first' }, surveyId: null },
      questions: [], responses: [], own: [],
    }, ...drafts])
    return answer<FormSummary>(form)
  },
  listForms: () => answer<FormList>([...loadDrafts().map(d => d.form), ...listForms]),
  getForm: id => {
    const d = findDraft(id)
    return answer<FormPage>(d ? current(d) : examples)
  },
  setFormQuestions: (id, ids, version) => {
    const d = findDraft(id)
    if (!d || d.form.status !== 'draft' || d.form.version !== version) return fail('conflict')
    const list = ids.map(lookup)
    if (list.some(q => !q)) return fail('not_found')
    return answer(setList(d, list as QuestionRef[], 0))
  },
  addFormQuestions: (id, ids) => {
    const d = findDraft(id)
    if (!d || d.form.status !== 'draft') return fail('conflict')
    const fresh = [...new Set(ids)].filter(i => !d.questions.some(q => q.id === i)).map(lookup)
    if (fresh.some(q => !q)) return fail('not_found')
    const room = fresh.slice(0, Math.max(0, 60 - d.questions.length)) as QuestionRef[]
    return answer(setList(d, [...d.questions, ...room], room.length))
  },
  saveOwnQuestion: (formId, q) => {
    const d = findDraft(formId)
    if (!d || d.form.status !== 'draft') return fail('conflict')
    const labels = q.options.map(o => o.trim())
    const choice = q.kind === 'single' || q.kind === 'multi'
    const bad = !q.text.trim() || q.text.length > 300 || labels.some(o => !o || o.length > 100)
      || (choice && (labels.length < 2 || labels.length > 20 || new Set(labels).size !== labels.length))
    if (bad) return fail('invalid_input')
    const id = q.id ?? `${formId}/own${String(d.own.length + 1).padStart(3, '0')}`
    const ref: QuestionRef = {
      id, text: q.text.trim(), stem: null, item: null, kind: q.kind,
      survey: { id: formId, title: d.form.title, source: 'openform', origin: 'created', yearStart: null, yearEnd: null,
        country: null, nRespondents: null, dataLevel: 'none', licence: null, sourceUrl: null },
    }
    d.own = [...d.own.filter(o => o.id !== id), ref]
    d.questions = d.questions.map(o => (o.id === id ? ref : o))
    update(d)
    return answer<QuestionRef>(ref)
  },
  createGoogleForm: (id, publishToLibrary) => {
    const d = findDraft(id)
    if (d) {
      d.form = { ...d.form, status: 'published', responderUrl: createGoogleForm.responderUrl, publishToLibrary,
        publish: { state: 'blocked', reason: 'Request respondents, then close the request' } }
      update(d)
    }
    return answer<GoogleFormLink>(createGoogleForm)
  },
  requestRespondents: (id, r) => {
    const d = findDraft(id)
    if (d) {
      d.form = { ...d.form, requestStatus: 'open', nWanted: r.nWanted, creditsEach: r.creditsEach,
        publish: { state: 'blocked', reason: 'Close the respondent request first' } }
      update(d)
    }
    return nothing()
  },
  closeRequest: id => {
    const d = findDraft(id)
    if (d) {
      d.form = { ...d.form, requestStatus: 'closed', publish: d.form.publishToLibrary
        ? { state: 'ready', reason: null } : { state: 'blocked', reason: 'Answers were not shared with the library' } }
      update(d)
    }
    return nothing()
  },
  publishForm: id => {
    const d = findDraft(id)
    if (!d || d.form.publish.state !== 'ready') return fail('conflict')
    d.form.publish = { state: 'running', reason: null }
    d.doneAt = Date.now() + 2000
    update(d)
    return nothing()
  },
  earn: () => answer<EarnPage>(earn),
  vote: nothing,
}

// Signed out, every call that needs an account fails like the api would.
const PUBLIC = new Set(['signIn', 'signOut', 'me', 'home', 'search', 'getQuestion', 'getSurvey', 'compare'])
export const mock = Object.fromEntries(Object.entries(mockApi).map(([name, fn]) => [name,
  PUBLIC.has(name) ? fn : (...args: unknown[]) => (sessionStorage.getItem('mockSignedOut') ? fail('not_signed_in') : (fn as (...a: unknown[]) => unknown)(...args)),
])) as unknown as OpenFormAPI
