import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <div style={{ padding: '3rem', textAlign: 'center' }}>
      <p>Page not found.</p>
      <Link to="/">← Back to library</Link>
    </div>
  )
}
