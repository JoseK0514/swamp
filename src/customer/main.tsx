import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LangProvider } from '../lang'
import '../styles.css'
import { CustomerPage } from './CustomerPage'
import { since } from '../ui/Waiting'
import { live } from './live'

// The page of a link, /p/#KEY. What comes after # never reaches the server.
const outline = since()
const root = createRoot(document.getElementById('root')!)
const draw = (e?: Event) => root.render(<StrictMode><LangProvider><div className="flex min-h-dvh flex-col" style={e ? undefined : outline}><CustomerPage key={location.hash} store={live} paperKey={location.hash.slice(1)} /></div></LangProvider></StrictMode>)
addEventListener('hashchange', draw)
draw()
