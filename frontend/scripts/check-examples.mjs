// Checks every file in contract/examples/ against its type in contract/api.ts:
// JSON Schemas are generated from the TypeScript types, then each example is validated with ajv.
// TypeScript alone can't do this: an imported JSON file has wide types ("single" becomes string).
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'
import { createGenerator } from 'ts-json-schema-generator'

const contract = fileURLToPath(new URL('../../contract/', import.meta.url))
const apiPath = contract + 'api.ts'

// Example file (without .json) -> response type. OpenFormAPI itself is never generated (it uses File).
const TYPES = {
  me: 'Me', me_signed_out: 'Me', home: 'Home', search: 'SearchResult', getQuestion: 'QuestionPage',
  getSurvey: 'SurveyPage', compare: 'ComparePage', wallet: 'WalletPage', download: 'DownloadLink',
  createUpload: 'NewUpload', listUploads: 'UploadList', getUpload: 'UploadPage', createForm: 'FormSummary',
  listForms: 'FormList', getForm: 'FormPage', createGoogleForm: 'GoogleFormLink', earn: 'EarnPage',
  setFormQuestions: 'FormQuestionsResult', addFormQuestions: 'FormQuestionsResult', saveOwnQuestion: 'QuestionRef',
}

const problems = []
const names = dir => readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort()
const sameSet = (label, want, got) => {
  const missing = want.filter(x => !got.includes(x)), extra = got.filter(x => !want.includes(x))
  if (missing.length || extra.length) problems.push(`${label}: missing [${missing}] extra [${extra}]`)
}

// Guards: the map, the example files and the API interface must agree.
const api = readFileSync(apiPath, 'utf8')
const iface = api.slice(api.indexOf('export interface OpenFormAPI'), api.indexOf('export interface Route'))
const calls = [...iface.matchAll(/^\s+(\w+)\(.*\): Promise<(\w+)>;/gm)].filter(m => m[2] !== 'void')
sameSet('map vs example files', Object.keys(TYPES).sort(), names(contract + 'examples'))
for (const [, call, type] of calls) {
  if (TYPES[call] !== type) problems.push(`call ${call} returns ${type} but the map says ${TYPES[call]}`)
}
const codes = [...api.match(/export type ErrorCode =[^;]+;/)[0].matchAll(/"(\w+)"/g)].map(m => m[1]).sort()
sameSet('ErrorCode vs errors/ files', codes, names(contract + 'examples/errors'))

// Validation.
const generator = createGenerator({ path: apiPath, skipTypeCheck: true, expose: 'export', additionalProperties: false })
const ajv = new Ajv({ allErrors: true, strict: false })
const validators = {}
const validate = (type, file) => {
  validators[type] ??= ajv.compile(generator.createSchema(type))
  const data = JSON.parse(readFileSync(file, 'utf8'))
  if (!validators[type](data)) {
    const why = validators[type].errors.slice(0, 3).map(e => `${e.instancePath || '/'} ${e.message}`).join('; ')
    problems.push(`${file.slice(contract.length)} is not a valid ${type}: ${why}`)
  }
  return data
}
// Missing files are already reported by the guards above; validate the ones that exist.
const exampleFiles = names(contract + 'examples'), errorFiles = names(contract + 'examples/errors')
for (const [name, type] of Object.entries(TYPES)) {
  if (exampleFiles.includes(name)) validate(type, `${contract}examples/${name}.json`)
}
for (const code of codes.filter(c => errorFiles.includes(c))) {
  const data = validate('ApiError', `${contract}examples/errors/${code}.json`)
  if (data.error !== code) problems.push(`errors/${code}.json has error "${data.error}"`)
}

if (problems.length) {
  console.error(`check:examples failed (${problems.length}):\n- ` + problems.join('\n- '))
  process.exit(1)
}
console.log(`check:examples ok: ${Object.keys(TYPES).length} examples and ${codes.length} errors match contract/api.ts`)
