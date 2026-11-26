// OpenForm API contract: what the web app and the api send each other.
// PROPOSAL until Backend agrees (contract freeze, 29 Nov 2026). Rules: contract/CONTRACT.md part 4.
// Every example in contract/examples/ is checked against these types by `npm run check:examples` (frontend/).

// ---------- shared values ----------

export type Kind = "single" | "multi" | "numeric" | "text" | "date";
export type DataLevel = "rows" | "counts" | "none";
export type Origin = "public" | "upload" | "created";

export type ErrorCode =
  | "not_signed_in" | "not_enough_credits" | "not_found" | "conflict"
  | "not_ready" | "no_rows" | "invalid_upload" | "invalid_input";
export interface ApiError { error: ErrorCode; message: string }

// ---------- account ----------

export type NoticeType = "answers" | "requests" | "uploads";
export interface Notice { id: string; type: NoticeType; text: string; href: string; read: boolean }
export interface Settings { shareAnswersByDefault: boolean; notices: Record<NoticeType, boolean> } // notices: which types me() returns
// A signed-out visitor gets { signedIn: false }, never a 401: home and search are public.
export type Me =
  | { signedIn: false }
  | { signedIn: true; name: string; email: string; balance: number; notices: Notice[]; settings: Settings };

// ---------- library ----------

export interface Home { surveys: number; questions: number; sources: number; topics: string[] }

export interface SurveySummary {
  id: string; title: string; source: string; origin: Origin;
  yearStart: number | null; yearEnd: number | null; country: string | null; // null = several countries
  nRespondents: number | null; dataLevel: DataLevel; licence: string | null; sourceUrl: string | null;
}

export interface Question {
  id: string; surveyId: string; varName: string; section: string | null;
  text: string; stem: string | null; item: string | null; kind: Kind;
}

// stem + item split a battery question ("How much do you trust…" + "the police"); null when not a battery.
export interface QuestionRef { id: string; text: string; stem: string | null; item: string | null; kind: Kind; survey: SurveySummary }
export interface Option { code: string; label: string; missing: boolean }
export interface Distribution { by: "all" | "country"; group: string; counts: Record<string, number> } // code -> n

// What the user can get: the file (price in credits), only the counts, or only the wording.
export type Access =
  | { kind: "download"; price: number; owned: boolean }
  | { kind: "distributions"; sourceUrl: string | null }
  | { kind: "metadata"; sourceUrl: string | null };

export type Facet = "source" | "kind" | "dataLevel";
export interface SearchParams {
  q: string; tab: "questions" | "surveys";
  source?: string; kind?: Kind; dataLevel?: DataLevel; page: number;
}
export interface ResultGroup { survey: SurveySummary; questions: QuestionRef[] } // best hit first
export interface SearchResult {
  q: string; tab: "questions" | "surveys";
  groups: ResultGroup[]; surveys: SurveySummary[];
  total: number; page: number; pages: number;
  facets: Record<Facet, { value: string; count: number }[]>;
}

export interface SimilarRef { question: QuestionRef; score: number; status: "suggested" | "verified" }
export interface QuestionPage {
  question: Question; survey: SurveySummary; options: Option[]; distributions: Distribution[];
  sameWording: QuestionRef[]; similar: SimilarRef[]; access: Access;
}

export interface SurveyPage {
  survey: SurveySummary; abstract: string | null; keywords: string[];
  sections: { name: string; questions: QuestionRef[] }[]; access: Access;
}

export interface ComparePage {
  a: SurveySummary; b: SurveySummary;
  shared: { a: QuestionRef; b: QuestionRef; link: "same_wording" | "similar"; optionsA: Option[]; optionsB: Option[] }[];
  onlyA: QuestionRef[]; onlyB: QuestionRef[];
}

// ---------- credits ----------

export type LedgerReason = "signup" | "upload" | "publish" | "download" | "hold" | "refund" | "answer" | "curation";
export interface LedgerEntry { id: number; at: string; reason: LedgerReason; amount: number; ref: string }
export interface WalletPage { balance: number; ledger: LedgerEntry[]; unlocked: SurveySummary[] }
export interface DownloadLink { url: string; expiresAt: string }

// ---------- uploads ----------

export type UploadStatus = "uploaded" | "profiling" | "needs_review" | "publishing" | "published" | "failed";
export interface UploadSummary { id: string; title: string; status: UploadStatus; createdAt: string; surveyId: string | null }
export type UploadList = UploadSummary[];
export interface NewUpload { id: string }
export interface MappingRow { column: string; text: string; kind: Kind; options: Option[]; confidence: number; confirmed: boolean }
export interface PrivacyIssue { column: string; problem: string; action: "drop" | "keep" | null } // null until the uploader decides
export interface UploadPage {
  id: string; title: string; description: string | null; fileName: string;
  status: UploadStatus; error: string | null;
  mapping: MappingRow[]; privacy: PrivacyIssue[]; surveyId: string | null;
}
export interface CreateUploadInput { csv: File; codebook: File | null; title: string; description: string | null; consent: true }

// ---------- forms and respondents ----------

export type FormStatus = "draft" | "published" | "closed";
export type RequestStatus = "none" | "open" | "closed";
export interface FormSummary { id: string; title: string; status: FormStatus; nQuestions: number; requestStatus: RequestStatus; createdAt: string }
export type FormList = FormSummary[];
export interface FormResponse { id: string; submittedAt: string; qualityRules: number; credited: number; consented: boolean }
export interface FormPage {
  form: FormSummary & {
    responderUrl: string | null; publishToLibrary: boolean;
    nWanted: number; creditsEach: number; nPaid: number;
    version: number; publish: PublishState; surveyId: string | null; // surveyId: the created survey, once published
  };
  questions: QuestionRef[]; responses: FormResponse[];
}
export interface GoogleFormLink { formId: string; responderUrl: string }
// Whether "Add the answers to the library" can run now, and why not.
export interface PublishState { state: "blocked" | "ready" | "running" | "done"; reason: string | null }
// The user's own question; options are labels in order, coded 1..n by the api.
export interface OwnQuestionInput { id?: string; text: string; kind: Kind; options: string[] }
// Every change to a draft's list bumps version; a stale version gets 409 conflict.
export interface FormQuestionsResult { version: number; added: number }
export interface RespondentRequest { nWanted: number; creditsEach: number } // both > 0

// ---------- earn ----------

export interface FormToAnswer { id: string; title: string; nQuestions: number; creditsEach: number; responderUrl: string }
export interface PairTask { a: QuestionRef; b: QuestionRef; score: number }
export interface EarnPage { balance: number; forms: FormToAnswer[]; pairs: PairTask[] }
export interface CurationVote { questionA: string; questionB: string; same: boolean }

// ---------- the 30 calls ----------

export interface OpenFormAPI {
  signIn(returnTo?: string): void; // browser redirect to Google, not a fetch; back to returnTo (a same-site path) after
  signOut(): Promise<void>;
  me(): Promise<Me>;
  saveSettings(settings: Settings): Promise<void>;
  markNoticesSeen(): Promise<void>;
  home(): Promise<Home>;
  search(p: SearchParams): Promise<SearchResult>;
  getQuestion(id: string): Promise<QuestionPage>;
  getSurvey(id: string): Promise<SurveyPage>;
  compare(a: string, b: string): Promise<ComparePage>;
  wallet(): Promise<WalletPage>;
  download(surveyId: string): Promise<DownloadLink>;
  createUpload(input: CreateUploadInput): Promise<NewUpload>;
  listUploads(): Promise<UploadList>;
  getUpload(id: string): Promise<UploadPage>;
  saveMapping(id: string, mapping: MappingRow[]): Promise<void>;
  reviewPrivacy(id: string, column: string, action: "drop" | "keep"): Promise<void>;
  publishUpload(id: string): Promise<void>;
  createForm(title: string): Promise<FormSummary>;
  listForms(): Promise<FormList>;
  getForm(id: string): Promise<FormPage>;
  setFormQuestions(id: string, questionIds: string[], version: number): Promise<FormQuestionsResult>;
  addFormQuestions(id: string, questionIds: string[]): Promise<FormQuestionsResult>;
  saveOwnQuestion(formId: string, question: OwnQuestionInput): Promise<QuestionRef>;
  createGoogleForm(id: string, publishToLibrary: boolean): Promise<GoogleFormLink>;
  requestRespondents(id: string, request: RespondentRequest): Promise<void>;
  closeRequest(id: string): Promise<void>;
  publishForm(id: string): Promise<void>;
  earn(): Promise<EarnPage>;
  vote(vote: CurationVote): Promise<void>;
}

// ---------- paths (Backend mirrors this table; it is a proposal until Backend confirms) ----------

export interface Route { method: "GET" | "POST" | "PUT"; path: string }

// {id} in a question path is the whole id with its "/" (ids are path-type parameters).
export const ROUTES = {
  signIn: { method: "GET", path: "/api/auth/google" },
  signOut: { method: "POST", path: "/api/auth/logout" },
  me: { method: "GET", path: "/api/me" },
  saveSettings: { method: "PUT", path: "/api/me/settings" },
  markNoticesSeen: { method: "POST", path: "/api/me/notices/seen" },
  home: { method: "GET", path: "/api/home" },
  search: { method: "GET", path: "/api/search" },
  getQuestion: { method: "GET", path: "/api/questions/{id}" },
  getSurvey: { method: "GET", path: "/api/surveys/{id}" },
  compare: { method: "GET", path: "/api/compare" },
  wallet: { method: "GET", path: "/api/wallet" },
  download: { method: "POST", path: "/api/surveys/{id}/download" },
  createUpload: { method: "POST", path: "/api/uploads" },
  listUploads: { method: "GET", path: "/api/uploads" },
  getUpload: { method: "GET", path: "/api/uploads/{id}" },
  saveMapping: { method: "PUT", path: "/api/uploads/{id}/mapping" },
  reviewPrivacy: { method: "POST", path: "/api/uploads/{id}/privacy/{column}" },
  publishUpload: { method: "POST", path: "/api/uploads/{id}/publish" },
  createForm: { method: "POST", path: "/api/forms" },
  listForms: { method: "GET", path: "/api/forms" },
  getForm: { method: "GET", path: "/api/forms/{id}" },
  setFormQuestions: { method: "PUT", path: "/api/forms/{id}/questions" },
  addFormQuestions: { method: "POST", path: "/api/forms/{id}/questions" },
  saveOwnQuestion: { method: "POST", path: "/api/forms/{id}/own-questions" },
  createGoogleForm: { method: "POST", path: "/api/forms/{id}/google" },
  requestRespondents: { method: "POST", path: "/api/forms/{id}/request" },
  closeRequest: { method: "POST", path: "/api/forms/{id}/close" },
  publishForm: { method: "POST", path: "/api/forms/{id}/publish" },
  earn: { method: "GET", path: "/api/earn" },
  vote: { method: "POST", path: "/api/curation" },
} as const satisfies Record<keyof OpenFormAPI, Route>;
