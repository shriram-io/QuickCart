import React from 'react'

interface SiteFooterProps {
  onNavigate: (page: 'home' | 'privacy' | 'terms') => void
  phone?: string
  email?: string
}

export const SiteFooter: React.FC<SiteFooterProps> = ({
  onNavigate,
  phone = '+91-0000000000',
  email = 'shriram.project1@gmail.com',
}) => {
  const year = new Date().getFullYear()

  const linkStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
    fontSize: '13px',
    color: '#64748b',
    textDecoration: 'none',
    cursor: 'pointer',
  }

  return (
    <footer
      style={{
        width: '100%',
        borderTop: '1px solid #e2e8f0',
        marginTop: '28px',
        padding: '18px 0 6px',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px 24px',
          fontSize: '13px',
          color: '#64748b',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            style={{ ...linkStyle, fontWeight: 600, color: '#14251b' }}
          >
            &copy; {year} QuickCart
          </button>
          <span>&middot;</span>
          <span>Store policies vary by location.</span>
        </div>

        <nav
          aria-label="Footer navigation"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '18px' }}
        >
          <button type="button" onClick={() => onNavigate('privacy')} style={linkStyle}>
            Privacy Policy
          </button>
          <button type="button" onClick={() => onNavigate('terms')} style={linkStyle}>
            Terms of Use
          </button>
          <a href={`tel:${phone.replace(/[^+\d]/g, '')}`} style={linkStyle}>
            Call Support
          </a>
          <a href={`mailto:${email}`} style={linkStyle}>
            Contact Support
          </a>
        </nav>
      </div>
    </footer>
  )
}
