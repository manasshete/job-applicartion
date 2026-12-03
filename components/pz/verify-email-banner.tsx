'use client'

import { useState, useSyncExternalStore } from 'react'
import { Mail, X } from 'lucide-react'
import { useApp } from './app-context'

const DISMISS_KEY = 'pz-verify-email-banner'

const subscribe = () => () => {}
const getSnapshot = () => {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}
const getServerSnapshot = () => true

/**
 * Soft banner shown at the top of the dashboard when the user's email has not
 * been verified yet, with a one-click button to resend the verification link.
 */
export function VerifyEmailBanner() {
  const { account, toast } = useApp()
  const storedDismissed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const [localDismissed, setLocalDismissed] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  if (account.emailVerified !== false || storedDismissed || localDismissed) return null

  const dismiss = () => {
    setLocalDismissed(true)
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  const resend = async () => {
    setSending(true)
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast(data.error || 'Could not resend verification email.')
        return
      }
      if (data.alreadyVerified) {
        toast('Your email is already verified.')
        setLocalDismissed(true)
        return
      }
      setSent(true)
      toast(`Verification link sent to ${account.email}.`)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="credits-banner" role="status">
      <Mail aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>Verify your email address.</b>{' '}
        <span>
          {sent
            ? `We sent a fresh link to ${account.email}. Check your inbox (and spam folder).`
            : `Confirm ${account.email} to keep your account secure and receive important updates.`}
        </span>
      </div>
      <div className="credits-actions">
        <button
          type="button"
          className="btn btn-p"
          style={{ minHeight: 34 }}
          disabled={sending || sent}
          onClick={() => void resend()}
        >
          {sending ? 'Sending…' : sent ? 'Link sent' : 'Resend link'}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={dismiss}
          aria-label="Hide this message for now"
          data-tip="Hide for now"
        >
          <X />
        </button>
      </div>
    </div>
  )
}
