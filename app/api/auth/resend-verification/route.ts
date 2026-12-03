import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/admin/service-client'
import { getCurrentUser } from '@/lib/auth/server'
import { getClientIp, isSameOrigin } from '@/lib/auth/request'
import { authRateLimit } from '@/lib/auth/rate-limit'
import { getRequestAuditMeta, issueVerificationEmail } from '@/lib/auth/verification-log'

const RESEND_COOLDOWN_MS = 60 * 1000 // 60 seconds between sends

/**
 * POST /api/auth/resend-verification
 *
 * Sends a fresh verification link to the signed-in user's email address and
 * logs the event to Supabase email_verification_logs.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const sessionUser = await getCurrentUser()
    if (!sessionUser) {
      return NextResponse.json({ error: 'Please log in to resend a verification email' }, { status: 401 })
    }

    const ip = getClientIp(request)
    const allowed = (
      await Promise.all([
        authRateLimit(`verify-resend:user:${sessionUser.id}`, 5, 15 * 60 * 1000),
        authRateLimit(`verify-resend:ip:${ip}`, 15, 15 * 60 * 1000),
      ])
    ).every(Boolean)

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many verification emails requested. Please wait a few minutes.' },
        { status: 429 }
      )
    }

    const admin = createAdminClient()
    const { data: user, error: lookupError } = await admin
      .from('app_users')
      .select('id, email, email_verified, verification_sent_at')
      .eq('id', sessionUser.id)
      .maybeSingle()

    if (lookupError) {
      if (lookupError.message.includes('email_verified')) {
        return NextResponse.json(
          { error: 'Email verification is not enabled on the database yet (run migration 015).' },
          { status: 503 }
        )
      }
      console.error('[v0] resend-verification lookup error:', lookupError.message)
      return NextResponse.json({ error: 'An error occurred' }, { status: 500 })
    }

    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    }

    if (user.email_verified) {
      return NextResponse.json({ success: true, alreadyVerified: true })
    }

    if (user.verification_sent_at) {
      const elapsedMs = Date.now() - new Date(user.verification_sent_at).getTime()
      if (elapsedMs < RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000)
        return NextResponse.json(
          { error: `Please wait ${waitSec}s before requesting another link.` },
          { status: 429 }
        )
      }
    }

    const { ipAddress, userAgent } = getRequestAuditMeta(request)
    const result = await issueVerificationEmail({
      userId: user.id,
      email: user.email,
      event: 'resent',
      ipAddress,
      userAgent,
    })

    if (!result.ok) {
      const status = result.reason === 'missing_schema' ? 503 : 500
      return NextResponse.json(
        { error: 'Could not send verification email right now. Please try again later.' },
        { status }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[v0] resend-verification error:', error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: 'An error occurred' }, { status: 500 })
  }
}
