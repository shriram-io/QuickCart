import React from 'react'

interface LegalPageProps {
  onBack: () => void
}

export const PrivacyPolicyPage: React.FC<LegalPageProps> = ({ onBack }) => (
  <main className="max-w-3xl mx-auto px-4 py-10 text-neutral-800 space-y-6">
    <button
      type="button"
      onClick={onBack}
      className="text-sm font-medium text-[#14251b] hover:underline cursor-pointer"
    >
      &larr; Back to QuickCart
    </button>
    <h1 className="text-2xl font-bold text-[#14251b]">Privacy Policy</h1>
    <p className="text-sm text-neutral-500">Last updated: {new Date().getFullYear()}</p>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">1. Information We Collect</h2>
      <p>
        QuickCart collects account credentials (such as email address for authentication via Supabase),
        store configuration details, and order records required to fulfill self-scan and delivery orders.
      </p>
    </section>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">2. Local Receipt Caching</h2>
      <p>
        Completed receipts may be cached locally in your browser to support offline viewing.
        Clearing your browser storage removes these locally cached receipts.
      </p>
    </section>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">3. Data Isolation &amp; Security</h2>
      <p>
        Store data is isolated by store ID using PostgreSQL Row-Level Security (RLS) policies in Supabase.
        We do not sell personal data to third parties.
      </p>
    </section>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">4. Contact</h2>
      <p>
        For privacy questions, email{' '}
        <a href="mailto:shriram.project1@gmail.com" className="text-[#14251b] underline">
          shriram.project1@gmail.com
        </a>.
      </p>
    </section>
  </main>
)

export const TermsOfServicePage: React.FC<LegalPageProps> = ({ onBack }) => (
  <main className="max-w-3xl mx-auto px-4 py-10 text-neutral-800 space-y-6">
    <button
      type="button"
      onClick={onBack}
      className="text-sm font-medium text-[#14251b] hover:underline cursor-pointer"
    >
      &larr; Back to QuickCart
    </button>
    <h1 className="text-2xl font-bold text-[#14251b]">Terms of Service</h1>
    <p className="text-sm text-neutral-500">Last updated: {new Date().getFullYear()}</p>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">1. Use of Service</h2>
      <p>
        QuickCart provides self-scan checkout, cashier verification, and delivery tracking tools for
        participating stores and their customers.
      </p>
    </section>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">2. Accounts &amp; Roles</h2>
      <p>
        Store owners are responsible for managing team access and assigning staff or manager roles only
        to authorized personnel.
      </p>
    </section>

    <section className="space-y-2 text-sm leading-relaxed">
      <h2 className="text-lg font-semibold">3. Orders &amp; Verification</h2>
      <p>
        In-store and delivery orders remain subject to store verification, stock availability, and
        payment confirmation by the participating store.
      </p>
    </section>
  </main>
)

export const NotFoundPage: React.FC<LegalPageProps> = ({ onBack }) => (
  <main className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center space-y-4">
    <p className="text-sm font-semibold uppercase tracking-widest text-neutral-500">404 Error</p>
    <h1 className="text-3xl font-bold text-[#14251b]">Page not found</h1>
    <p className="text-sm text-neutral-600 max-w-md">
      The page you are looking for does not exist or may have been moved.
    </p>
    <button
      type="button"
      onClick={onBack}
      className="mt-2 px-5 py-2.5 rounded-lg bg-[#14251b] text-white text-sm font-medium hover:opacity-90 transition cursor-pointer"
    >
      Return to QuickCart
    </button>
  </main>
)
