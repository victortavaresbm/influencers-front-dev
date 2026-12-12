// The Brand's view of how a form did, from identity's counts. Pure, so it runs
// under `node --test` without Next.
import type { ApplicationFormPerformance } from "../api/application-forms"

// No data source (still loading, or identity failed) shows `—`; a real zero
// shows `0` (architecture#35).
const NONE = "—"

export interface PerformanceView {
  metrics: { visitors: string; started: string; submitted: string; completion: string }
  // Mean time from starting to sending; null when nothing was sent.
  avgMs: number | null
  funnel: { pageId: string; label: string; count: number }[]
  devices: { device: "mobile" | "tablet" | "desktop"; count: number }[]
  sources: { source: "link" | "campaign"; count: number }[]
  utms: { label: string; count: number }[]
  // The series the timeline chart draws: visits, drafts started, drafts sent.
  timeline: { date: string; visitors: number; responses: number; leads: number }[]
}

// The completion rate is undefined while nothing started.
export function completionText(perf: ApplicationFormPerformance | null) {
  if (!perf || perf.started <= 0) return NONE
  return `${Math.round(perf.completionRate * 100)}%`
}

// Only counts and labels are copied: nothing identifies a person.
export function presentPerformance(
  perf: ApplicationFormPerformance | null,
  pages: { id: string; name: string }[],
  noUtm: string,
): PerformanceView {
  const drafts = new Map((perf?.funnel ?? []).map((step) => [step.pageId, step.drafts]))
  const known = new Set(pages.map((page) => page.id))
  // The funnel follows the form's pages; a page no longer in it goes last.
  const funnel = [
    ...pages.map((page) => ({ pageId: page.id, label: page.name || page.id, count: drafts.get(page.id) ?? 0 })),
    ...(perf?.funnel ?? [])
      .filter((step) => !known.has(step.pageId))
      .map((step) => ({ pageId: step.pageId, label: step.pageId, count: step.drafts })),
  ]
  if (!perf) {
    return {
      metrics: { visitors: NONE, started: NONE, submitted: NONE, completion: NONE },
      avgMs: null,
      funnel,
      devices: [],
      sources: [],
      utms: [],
      timeline: [],
    }
  }
  return {
    metrics: {
      visitors: String(perf.visits),
      started: String(perf.started),
      submitted: String(perf.submitted),
      completion: completionText(perf),
    },
    avgMs: perf.avgSecondsToSubmit == null ? null : perf.avgSecondsToSubmit * 1000,
    funnel,
    devices: [
      { device: "mobile", count: perf.devices.mobile },
      { device: "tablet", count: perf.devices.tablet },
      { device: "desktop", count: perf.devices.desktop },
    ],
    sources: [
      { source: "link", count: perf.sources.link },
      { source: "campaign", count: perf.sources.campaign },
    ],
    utms: perf.utms.map((utm) => ({
      label: [utm.source, utm.medium, utm.campaign].filter((part) => part.trim()).join(" · ") || noUtm,
      count: utm.visits,
    })),
    timeline: perf.timeline.map((day) => ({
      date: day.day,
      visitors: day.visits,
      responses: day.started,
      leads: day.submitted,
    })),
  }
}
