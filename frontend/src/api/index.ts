import type { OpenFormAPI } from '@contract/api'
import { http } from './http'
import { mock } from './mock'

// The one-line switch: VITE_API=mock answers from contract/examples/, anything else calls the real api.
export const api: OpenFormAPI = import.meta.env.VITE_API === 'mock' ? mock : http
