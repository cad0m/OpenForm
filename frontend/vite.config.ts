import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

const contract = fileURLToPath(new URL('../contract', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@contract': contract } },
  server: {
    // contract/ sits outside frontend/; listing it replaces Vite's default, so keep the project root too
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), contract] },
    proxy: { '/api': 'http://localhost:8000' }, // backend port: proposal until Backend confirms
  },
})
