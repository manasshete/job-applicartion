import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/admin/service-client'
import { SESSION_COOKIE, sessionCookieOptions, signSession, verifySession } from '@/lib/auth/session'
import { getRequestAuditMeta, logEmailVerificationEvent } from '@/lib/auth/verification-log'

const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000 // 24 hours

/**
 * GET /api/auth/verify-email?token=<hex>
 *
 * Validates the verification token stored in app_users, marks the user
 * as email_verified = true, logs the event in Supabase, and redirects:
 *   - Success → /auth/verify-email?verified=1
 *   - Invalid / expired → /auth/verify-email?error=...
 */
export async function GET(request: NextRequest) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const token = request.nextUrl.searchParams.get('token')
  const { ipAddress, userAgent } = getRequestAuditMeta(request)

  if (!token || !/^[0-9a-f]{64}$/.test(token)) {
    await logEmailVerificationEvent({
      event: 'invalid_token',
      ipAddress,
      userAgent,
      details: { reason: 'malformed_or_missing_token' },
    })
    return NextResponse.redirect(`${siteUrl}/auth/verify-email?error=invalid_token`)
  }

  try {
    const admin = createAdminClient()

    const { data: user, error: lookupError } = await admin
      .from('app_users')
      .select('id, email, token_version, email_verified, verification_sent_at')
      .eq('email_verification_token', token)
      .maybeSingle()

    if (lookupError) {
      console.error('[v0] verify-email lookup error:', lookupError.message)
      return NextResponse.redirect(`${siteUrl}/auth/verify-email?error=server_error`)
    }

    if (!user) {
      await logEmailVerificationEvent({
        event: 'invalid_token',
        ipAddress,
        userAgent,
        details: { reason: 'token_not_found' },
      })
      return NextResponse.redirect(`${siteUrl}/auth/verify-email?error=invalid_token`)
    }

    // Check expiry (24h window)
    if (user.verification_sent_at) {
      const sentAt = new Date(user.verification_sent_at).getTime()
      if (Date.now() - sentAt > TOKEN_EXPIRY_MS) {
        await logEmailVerificationEvent({
          userId: user.id,
          email: user.email,
          event: 'expired_token',
          ipAddress,
          userAgent,
          details: { sentAt: user.verification_sent_at },
        })
        return NextResponse.redirect(`${siteUrl}/auth/verify-email?error=expired_token`)
      }
    }

    // Already verified — still redirect to success so the user isn't confused
    if (user.email_verified) {
      await logEmailVerificationEvent({
        userId: user.id,
        email: user.email,
        event: 'already_verified',
        ipAddress,
        userAgent,
      })
      return NextResponse.redirect(`${siteUrl}/auth/verify-email?verified=1`)
    }

    // Mark verified, clear token
    const { error: updateError } = await admin
      .from('app_users')
      .update({
        email_verified: true,
        email_verification_token: null,
        verification_sent_at: null,
      })
      .eq('id', user.id)

    if (updateError) {
      console.error('[v0] verify-email update error:', updateError.message)
      return NextResponse.redirect(`${siteUrl}/auth/verify-email?error=server_error`)
    }

    await logEmailVerificationEvent({
      userId: user.id,
      email: user.email,
      event: 'verified',
      ipAddress,
      userAgent,
    })

    const response = NextResponse.redirect(`${siteUrl}/auth/verify-email?verified=1`)

    // Refresh the session cookie if the same user is currently signed in
    const existingClaims = await verifySession(request.cookies.get(SESSION_COOKIE)?.value)
    if (existingClaims && existingClaims.id === user.id) {
      const refreshed = await signSession(
        { id: user.id, email: user.email, emailVerified: true },
        user.token_version
      )
      response.cookies.set(SESSION_COOKIE, refreshed, sessionCookieOptions)
    }

    return response
  } catch (error) {
    console.error('[v0] verify-email error:', error instanceof Error ? error.message : String(error))
    return NextResponse.redirect(`${siteUrl}/auth/verify-email?error=server_error`)
  }
}
