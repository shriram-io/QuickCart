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

  return (
    <footer className="w-full border-t border-neutral-200 bg-white py-6 px-4 mt-auto">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-neutral-600">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-semibold text-[#14251b] hover:opacity-80 transition cursor-pointer"
          >
            QuickCart
          </button>
          <span className="hidden sm:inline text-neutral-300">|</span>
          <span>&copy; {year} QuickCart. All rights reserved.</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="hover:text-[#14251b] underline-offset-4 hover:underline cursor-pointer"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onNavigate('terms')}
            className="hover:text-[#14251b] underline-offset-4 hover:underline cursor-pointer"
          >
            Terms of Service
          </button>
          <a
            href={`tel:${phone.replace(/[^+\d]/g, '')}`}
            className="hover:text-[#14251b] underline-offset-4 hover:underline"
          >
            Call Support
          </a>
          <a
            href={`mailto:${email}`}
            className="hover:text-[#14251b] underline-offset-4 hover:underline"
          >
            Email Us
          </a>
        </div>
      </div>
    </footer>
  )
}
