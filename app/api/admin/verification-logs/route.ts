import { NextResponse } from 'next/server'
import { verifyAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/admin/service-client'

export const dynamic = 'force-dynamic'

const VALID_EVENTS = new Set([
  'sent',
  'resent',
  'send_failed',
  'verified',
  'already_verified',
  'expired_token',
  'invalid_token',
])

export async function GET(req: Request) {
  const check = await verifyAdmin()
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status })
  }

  const { searchParams } = new URL(req.url)
  const event = (searchParams.get('event') ?? '').trim()
  const search = (searchParams.get('search') ?? '').trim().slice(0, 100)

  try {
    const admin = createAdminClient()

    let logsQuery = admin
      .from('email_verification_logs')
      .select('id, user_id, email, event, ip_address, user_agent, details, created_at')
      .order('created_at', { ascending: false })
      .limit(100)

    if (event && VALID_EVENTS.has(event)) {
      logsQuery = logsQuery.eq('event', event)
    }

    if (search) {
      const safe = search.replace(/[%_]/g, '\\$&')
      logsQuery = logsQuery.ilike('email', `%${safe}%`)
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

    const [logsRes, recentRes, usersTotalRes, usersVerifiedRes] = await Promise.all([
      logsQuery,
      admin
        .from('email_verification_logs')
        .select('event')
        .gte('created_at', thirtyDaysAgo),
      admin.from('app_users').select('id', { count: 'exact', head: true }),
      admin
        .from('app_users')
        .select('id', { count: 'exact', head: true })
        .eq('email_verified', true),
    ])

    if (logsRes.error) {
      if (logsRes.error.message.includes('does not exist')) {
        return NextResponse.json({
          logs: [],
          summary: {
            totalUsers: usersTotalRes.count ?? 0,
            verifiedUsers: 0,
            sentLast30d: 0,
            verifiedLast30d: 0,
            failedLast30d: 0,
          },
          migrationRequired: true,
        })
      }
      throw logsRes.error
    }

    let sentLast30d = 0
    let verifiedLast30d = 0
    let failedLast30d = 0
    for (const row of recentRes.data ?? []) {
      if (row.event === 'sent' || row.event === 'resent') sentLast30d += 1
      else if (row.event === 'verified') verifiedLast30d += 1
      else if (row.event === 'send_failed' || row.event === 'expired_token' || row.event === 'invalid_token') {
        failedLast30d += 1
      }
    }

    return NextResponse.json({
      logs: logsRes.data ?? [],
      summary: {
        totalUsers: usersTotalRes.count ?? 0,
        verifiedUsers: usersVerifiedRes.error ? 0 : (usersVerifiedRes.count ?? 0),
        sentLast30d,
        verifiedLast30d,
        failedLast30d,
      },
      migrationRequired: false,
    })
  } catch (error) {
    console.error('[v0] Admin verification logs error:', error)
    return NextResponse.json({ error: 'Failed to load verification logs' }, { status: 500 })
  }
}
