// Which of the Brand's notices are a new request to decide. Pure, for `node --test`.
import type { Notice } from "../api/platform-notices"

const REQUESTS = new Set(["application_received", "campaign_participation_requested"])

// since: the newest notice already known; null before the first load, when the
// old ones must stay quiet.
export function newRequests(notices: Notice[], since: string | null): Notice[] {
  if (since === null) return []
  return notices.filter((notice) => REQUESTS.has(notice.template) && notice.createdAt > since)
}

export function newestAt(notices: Notice[], since: string | null): string {
  return notices.reduce((newest, notice) => (notice.createdAt > newest ? notice.createdAt : newest), since ?? "")
}
