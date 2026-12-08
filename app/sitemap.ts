import type { MetadataRoute } from 'next'
import { siteConfig } from '@/lib/site-config'

// Only list real, indexable public pages. lastModified/priority/changeFrequency
// are omitted on purpose: they were build timestamps, not real change dates.
const PATHS = [
  '',
  '/tools',
  '/tools/ats-resume-scanner',
  '/tools/resume-word-counter',
  '/tools/cover-letter-generator',
  '/privacy',
  '/terms',
  '/refund',
  '/cookies',
  '/data-deletion',
]

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((p) => ({ url: `${siteConfig.url}${p}` }))
}
