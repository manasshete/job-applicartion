import crypto from 'crypto'
import type { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/admin/service-client'
import { getClientIp } from '@/lib/auth/request'
import { sendEmailVerificationEmail } from '@/lib/email/resend'

export type VerificationLogEvent =
  | 'sent'
  | 'resent'
  | 'send_failed'
  | 'verified'
  | 'already_verified'
  | 'expired_token'
  | 'invalid_token'

export function getRequestAuditMeta(request: NextRequest): {
  ipAddress: string | null
  userAgent: string | null
} {
  const ip = getClientIp(request)
  const ua = request.headers.get('user-agent')?.trim().slice(0, 250) || null
  return {
    ipAddress: ip === 'unknown' ? null : ip,
    userAgent: ua,
  }
}

/**
 * Best-effort audit logger for email verification events in Supabase.
 * Never throws so missing migrations or transient DB errors never break auth.
 */
export async function logEmailVerificationEvent(params: {
  userId?: string | null
  email?: string | null
  event: VerificationLogEvent
  ipAddress?: string | null
  userAgent?: string | null
  details?: Record<string, unknown> | null
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('email_verification_logs').insert({
      user_id: params.userId ?? null,
      email: params.email ?? null,
      event: params.event,
      ip_address: params.ipAddress ?? null,
      user_agent: params.userAgent ?? null,
      details: params.details ?? null,
    })
    if (error && !error.message.includes('does not exist')) {
      console.warn('[v0] Failed to log email verification event:', error.message)
    }
  } catch (err) {
    console.warn(
      '[v0] Email verification logging error:',
      err instanceof Error ? err.message : String(err)
    )
  }
}

/**
 * Generates a fresh 32-byte hex verification token, saves it on app_users,
 * sends the email via Resend, and logs the outcome to email_verification_logs.
 */
export async function issueVerificationEmail(params: {
  userId: string
  email: string
  event: 'sent' | 'resent'
  ipAddress?: string | null
  userAgent?: string | null
}): Promise<{ ok: true } | { ok: false; reason: 'missing_schema' | 'db_error' | 'email_error'; message: string }> {
  const admin = createAdminClient()
  const verificationToken = crypto.randomBytes(32).toString('hex')
  const nowIso = new Date().toISOString()

  const { error: tokenError } = await admin
    .from('app_users')
    .update({
      email_verification_token: verificationToken,
      verification_sent_at: nowIso,
    })
    .eq('id', params.userId)

  if (tokenError) {
    if (tokenError.message.includes('does not exist')) {
      return { ok: false, reason: 'missing_schema', message: tokenError.message }
    }
    console.warn('[v0] Failed to store verification token:', tokenError.message)
    await logEmailVerificationEvent({
      userId: params.userId,
      email: params.email,
      event: 'send_failed',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      details: { stage: 'store_token', source: params.event, error: tokenError.message },
    })
    return { ok: false, reason: 'db_error', message: tokenError.message }
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const verifyUrl = `${siteUrl}/api/auth/verify-email?token=${verificationToken}`

  try {
    await sendEmailVerificationEmail(params.email, verifyUrl)
    await logEmailVerificationEvent({
      userId: params.userId,
      email: params.email,
      event: params.event,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      details: { sentAt: nowIso },
    })
    return { ok: true }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[v0] Failed to send verification email:', message)
    await logEmailVerificationEvent({
      userId: params.userId,
      email: params.email,
      event: 'send_failed',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      details: { stage: 'send_email', source: params.event, error: message },
    })
    return { ok: false, reason: 'email_error', message }
  }
}
