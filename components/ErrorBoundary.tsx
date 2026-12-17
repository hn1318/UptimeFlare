import { Component, ErrorInfo, ReactNode } from 'react'
import i18n from '@/util/i18n'

type Props = { children: ReactNode }
type State = { hasError: boolean }

/**
 * Last-resort client-side safety net: render errors in the status page (e.g. a
 * malformed state blob) show a friendly retry screen instead of Next's default
 * "Application error" overlay in production.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[status] render error:', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div
        style={{
          minHeight: '60vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '24px 16px',
          textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div style={{ fontSize: 22, fontWeight: 700 }}>{i18n.t('Something went wrong')}</div>
        <div style={{ opacity: 0.7, maxWidth: 420 }}>
          {i18n.t('An unexpected error occurred. Please reload the page.')}
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            marginTop: 8,
            padding: '8px 18px',
            borderRadius: 8,
            border: '1px solid currentColor',
            background: 'transparent',
            color: 'inherit',
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          {i18n.t('Try again')}
        </button>
      </div>
    )
  }
}
