'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AuthFrame } from '@/components/pz/auth-frame'

const ERROR_COPY: Record<string, string> = {
  invalid_token: 'This verification link is invalid or has already been used.',
  expired_token: 'This verification link has expired (links stay valid for 24 hours).',
  server_error: 'Something went wrong while verifying your email. Please try again.',
}

function VerifyEmailContent() {
  const params = useSearchParams()
  const verified = params.get('verified') === '1'
  const errorCode = params.get('error')

  const [resending, setResending] = useState(false)
  const [resent, setResent] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)

  const handleResend = async () => {
    setResending(true)
    setResendError(null)
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Could not resend verification email')
      }
      setResent(true)
    } catch (err) {
      setResendError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setResending(false)
    }
  }

  if (verified) {
    return (
      <AuthFrame title="Email verified">
        <p style={{ marginTop: 16 }}>
          Your email address is confirmed. You’re all set to use Pursuitz.
        </p>
        <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
          <Link href="/dashboard" className="btn btn-p">Go to dashboard</Link>
          <Link href="/auth/login" className="btn btn-q">Log in</Link>
        </div>
      </AuthFrame>
    )
  }

  const errorMessage = errorCode
    ? (ERROR_COPY[errorCode] ?? ERROR_COPY.server_error)
    : 'Check your inbox and click the verification link we sent you.'

  return (
    <AuthFrame title={errorCode ? 'Verification failed' : 'Verify your email'}>
      <p className={errorCode ? 'err' : 'muted'} role={errorCode ? 'alert' : undefined} style={{ marginTop: 16 }}>
        {errorMessage}
      </p>

      {resent && (
        <p role="status" style={{ marginTop: 16 }}>
          A new verification link has been sent to your email address.
        </p>
      )}
      {resendError && (
        <p className="err" role="alert" style={{ marginTop: 12 }}>
          {resendError}
        </p>
      )}

      <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
        {errorCode && !resent && (
          <button
            type="button"
            className="btn btn-p"
            onClick={() => void handleResend()}
            disabled={resending}
          >
            {resending ? 'Sending…' : 'Resend verification link'}
          </button>
        )}
        <Link href="/dashboard" className="btn btn-q">Go to dashboard</Link>
        <Link href="/auth/login" className="btn btn-q">Log in</Link>
      </div>
    </AuthFrame>
  )
}

export default function Page() {
  return (
    <Suspense>
      <VerifyEmailContent />
    </Suspense>
  )
}
