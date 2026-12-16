// Pure rules of the entry funnel screens.
import { ApiError } from "../api/client"

export function blockReasonProblem(reason: string): "block_reason_required" | null {
  return reason.trim() ? null : "block_reason_required"
}

// A refused application during the wait after a rejection says when it frees
// up (problem `retryAfter`).
export function reapplyWaitAt(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.code !== "reapply_not_yet") return null
  const at = err.problem?.retryAfter
  return typeof at === "string" ? at : null
}

const DATE_LOCALE = { pt: "pt-BR", en: "en-US", es: "es-ES" } as const

// "18/12/2026" in pt, the day the Creator may apply again.
export function formatWaitDate(iso: string, locale: keyof typeof DATE_LOCALE): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : new Intl.DateTimeFormat(DATE_LOCALE[locale], { dateStyle: "short" }).format(date)
}
