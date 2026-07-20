import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import App from './App'
import './styles/global.css'

const rootEl = document.getElementById('root')

const portfolioBase =
  import.meta.env.BASE_URL !== './'
    ? import.meta.env.BASE_URL.replace(/\/$/, '')
    : ''

if (portfolioBase && /\/index\.html$/.test(window.location.pathname)) {
  window.history.replaceState(
    null,
    '',
    `${portfolioBase}/${window.location.search}${window.location.hash}`,
  )
}

if (!rootEl) {
  document.body.innerHTML =
    '<p style="padding:2rem;font-family:system-ui">Root element #root not found.</p>'
} else {
  try {
    createRoot(rootEl).render(
      <StrictMode>
        <ErrorBoundary>
          <BrowserRouter
            basename={
              import.meta.env.BASE_URL.replace(/\/$/, '') || undefined
            }
          >
            <App />
          </BrowserRouter>
        </ErrorBoundary>
      </StrictMode>,
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    rootEl.innerHTML = `<pre style="padding:2rem;color:#c45c4a;white-space:pre-wrap">${message}</pre>`
    console.error(err)
  }
}
