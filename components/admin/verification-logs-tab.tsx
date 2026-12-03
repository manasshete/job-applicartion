'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AlertTriangle, CheckCircle2, Mail, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { StatCard, TabError, TabLoading, fetcher } from './shared'

type VerificationLogRow = {
  id: string
  user_id: string | null
  email: string | null
  event: string
  ip_address: string | null
  user_agent: string | null
  details: Record<string, unknown> | null
  created_at: string
}

type VerificationLogsResponse = {
  logs: VerificationLogRow[]
  summary: {
    totalUsers: number
    verifiedUsers: number
    sentLast30d: number
    verifiedLast30d: number
    failedLast30d: number
  }
  migrationRequired?: boolean
}

const EVENT_LABELS: Record<string, string> = {
  sent: 'Sent',
  resent: 'Resent',
  send_failed: 'Send failed',
  verified: 'Verified',
  already_verified: 'Already verified',
  expired_token: 'Expired token',
  invalid_token: 'Invalid token',
}

function eventVariant(event: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (event === 'verified') return 'default'
  if (event === 'send_failed' || event === 'expired_token' || event === 'invalid_token') {
    return 'destructive'
  }
  if (event === 'sent' || event === 'resent') return 'secondary'
  return 'outline'
}

export function VerificationLogsTab() {
  const [eventFilter, setEventFilter] = useState<string>('all')
  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const params = new URLSearchParams()
  if (eventFilter !== 'all') params.set('event', eventFilter)
  if (searchQuery) params.set('search', searchQuery)

  const url = `/api/admin/verification-logs?${params.toString()}`
  const { data, error, isLoading, mutate } = useSWR<VerificationLogsResponse>(url, fetcher, {
    revalidateOnFocus: false,
  })

  if (isLoading) return <TabLoading />
  if (error) return <TabError message={error.message} />

  const summary = data!.summary
  const logs = data!.logs
  const verifiedPct =
    summary.totalUsers > 0
      ? `${Math.round((summary.verifiedUsers / summary.totalUsers) * 100)}% of users`
      : undefined

  return (
    <div className="space-y-6">
      {data?.migrationRequired && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Run migrations <code>015_email_verification_v2.sql</code> and{' '}
          <code>016_email_verification_logs.sql</code> in the Supabase SQL Editor to start recording
          verification events.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Verified Accounts"
          value={`${summary.verifiedUsers} / ${summary.totalUsers}`}
          hint={verifiedPct}
          icon={ShieldCheck}
        />
        <StatCard label="Emails Sent (30d)" value={summary.sentLast30d} icon={Mail} />
        <StatCard label="Verified Events (30d)" value={summary.verifiedLast30d} icon={CheckCircle2} />
        <StatCard label="Failures / Expired (30d)" value={summary.failedLast30d} icon={AlertTriangle} />
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Email Verification Audit Log</CardTitle>
              <CardDescription>
                Latest 100 verification events stored in Supabase (`email_verification_logs`).
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => void mutate()}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                setSearchQuery(searchInput.trim())
              }}
              className="flex flex-1 gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Filter by email..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Button type="submit" variant="secondary">
                Search
              </Button>
            </form>
            <Select value={eventFilter} onValueChange={setEventFilter}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="All events" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All events</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
                <SelectItem value="resent">Resent</SelectItem>
                <SelectItem value="verified">Verified</SelectItem>
                <SelectItem value="already_verified">Already verified</SelectItem>
                <SelectItem value="expired_token">Expired token</SelectItem>
                <SelectItem value="invalid_token">Invalid token</SelectItem>
                <SelectItem value="send_failed">Send failed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {logs.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No verification log entries match this filter yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Time</th>
                    <th className="px-3 py-2.5 font-medium">Event</th>
                    <th className="px-3 py-2.5 font-medium">Email</th>
                    <th className="px-3 py-2.5 font-medium">IP</th>
                    <th className="px-3 py-2.5 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {logs.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                        {new Date(row.created_at).toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <Badge variant={eventVariant(row.event)}>
                          {EVENT_LABELS[row.event] ?? row.event}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{row.email ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted-foreground">
                        {row.ip_address ?? '—'}
                      </td>
                      <td className="max-w-xs truncate px-3 py-2 text-xs text-muted-foreground">
                        {row.details ? JSON.stringify(row.details) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
