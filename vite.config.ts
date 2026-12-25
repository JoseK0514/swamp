import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type IndexHtmlTransformContext } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { workApi } from './server/dev.ts'
import { WaitApp, WaitCustomerPage } from './src/ui/Waiting.tsx'

const about = 'Working preview of NEVORA Field, job software for small service companies, in Spanish and English. The owner tracks jobs on a board, with estimates, visits, tasks, invoices and payments. An employee sees only their own jobs, without prices, and writes visit reports with photos. All data is made up.'
// The example is one file, so the icons beside it are left out.
const describe = { name: 'describe-demo', transformIndexHtml: (html: string) => ({ html: html.replace(/ *<link rel="(apple-touch-icon|manifest)".*\n/g, ''), tags: [{ tag: 'meta', attrs: { name: 'claude:search', content: about }, injectTo: 'head' as const }] }) }

// Every icon comes in six weights. The software uses four, so "light" and "thin" stay out of what people download.
const lighterIcons = {
  name: 'lighter-icons',
  transform: (code: string, id: string) => (/@phosphor-icons.react.dist.defs/.test(id) ? { code: code.replace(/^ {2}\[\n {4}"(?:light|thin)",\n[^]*?^ {2}\],?\n/gm, ''), map: null } : null),
}

// Two libraries write a <style> into the page while it runs. The live site refuses it (vercel.json) and says so in the console each time. Nothing needs them: ui/sonner.tsx and styles.css already have those rules. Without them the example looks like the live site too.
const styles: [RegExp, RegExp, string][] = [[/\/sonner\/dist\/index\.mjs/, /^__insertCSS\(.*\);?$/m, ''], [/\/react-style-singleton\/dist\/es2015\/singleton\.js/, /if \(!document\)/, 'if (true)']]
const noStyles = {
  name: 'no-styles',
  transform(code: string, id: string) {
    const [, find, put] = styles.find(([file]) => file.test(id)) ?? []
    if (!find) return null
    // A new version can write it in another way.
    if (!find.test(code)) throw new Error(`No style to take out of ${id}`)
    return { code: code.replace(find, put!), map: null }
  },
}

// What each page shows until its program arrives: its own outline, from the same file that the program uses. The program then takes its place.
// The letters come at the same time as the styles, so the words do not change their shape after somebody starts to read.
const outline = {
  name: 'outline',
  transformIndexHtml(html: string, { path, bundle }: IndexHtmlTransformContext) {
    const built = (name: RegExp) => { const file = Object.keys(bundle ?? {}).find((x) => name.test(x)); return file && `/${file}` }
    const app = !path.startsWith('/p/'), letters = built(/latin-wght-normal/)
    const shape = app ? createElement(WaitApp, { logo: built(/nevora-field.*svg$/) ?? '/src/assets/nevora-field.svg' }) : createElement(WaitCustomerPage)
    return {
      html: html.replace('<div id="root"></div>', () => `<div id="root">${renderToStaticMarkup(shape)}</div>`),
      tags: [
        ...(app ? [{ tag: 'script', attrs: { src: '/inside.js' }, injectTo: 'head-prepend' as const }] : []),
        ...(letters ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: letters }, injectTo: 'head' as const }] : []),
      ],
    }
  },
}

const resolve = { alias: { '@': new URL('./src', import.meta.url).pathname } }

// "demo" builds one HTML file with example data, so it can be opened or shared without a server.
export default defineConfig(({ mode }) =>
  mode === 'demo'
    ? { resolve, publicDir: false, plugins: [lighterIcons, noStyles, react(), tailwindcss(), viteSingleFile(), describe], build: { outDir: 'dist-demo' } }
    // Two pages: the app, and the one that a customer opens with a link.
    : { resolve, plugins: [lighterIcons, noStyles, react(), tailwindcss(), outline, workApi()], build: { rollupOptions: { input: ['index.html', 'p/index.html'] } } },
)
