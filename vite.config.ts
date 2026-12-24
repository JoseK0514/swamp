import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { workApi } from './server/dev.ts'

const about = 'Working preview of Swamp, work order software for a small field crew, in Spanish and English. The owner tracks jobs, estimates, visits, tasks, invoices and payments. An employee sees only their own jobs, without prices, and writes visit reports with photos. All data is made up.'
const describe = { name: 'describe-demo', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'claude:search', content: about }, injectTo: 'head' as const }] }

// "demo" builds one HTML file with example data, so it can be opened or shared without a server.
export default defineConfig(({ mode }) =>
  mode === 'demo'
    ? { plugins: [react(), tailwindcss(), viteSingleFile(), describe], build: { outDir: 'dist-demo' } }
    : { plugins: [react(), tailwindcss(), workApi()] },
)
