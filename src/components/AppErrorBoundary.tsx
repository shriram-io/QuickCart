import React from 'react'

type State = { hasError: boolean; message: string }

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' }
  }

  componentDidCatch(error: Error) {
    console.error('AppErrorBoundary caught:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '24px', fontFamily: 'sans-serif', maxWidth: '480px', margin: '40px auto' }}>
          <h2 style={{ marginBottom: '8px', color: '#991b1b' }}>Something went wrong</h2>
          <p style={{ fontSize: '14px', color: '#334155', marginBottom: '16px' }}>
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 16px',
              borderRadius: '8px',
              border: 'none',
              background: '#15803d',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload App
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
