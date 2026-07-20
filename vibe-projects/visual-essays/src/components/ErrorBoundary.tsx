import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Visual Essays error:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: '2rem',
            maxWidth: '40rem',
            margin: '2rem auto',
            fontFamily: 'system-ui, sans-serif',
            color: '#f0ebe3',
            background: '#1a1210',
            border: '1px solid #c45c4a',
            borderRadius: '4px',
          }}
        >
          <h1 style={{ marginTop: 0, fontSize: '1.25rem' }}>Something went wrong</h1>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.85rem', opacity: 0.9 }}>
            {this.state.error.message}
          </pre>
          <p style={{ fontSize: '0.9rem' }}>
            Try running <code>npm run dev</code> and open{' '}
            <a href="http://localhost:5173/" style={{ color: '#e8b4a8' }}>
              http://localhost:5173/
            </a>
            . Do not open <code>index.html</code> directly from the file explorer.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: '1rem',
              padding: '0.5rem 1rem',
              cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
