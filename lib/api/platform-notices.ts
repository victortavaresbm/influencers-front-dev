// The in-app notices as notifications answers them (api/openapi.yaml:
// listMyNotices, markNoticeRead, listMarcaNotices). Not the opt-in and terms
// warnings of creator-notices.ts. No Next here, so it runs under `node --test`.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

// Whose notices: the Creator's own (me class) or the active Marca's.
export type NoticeSide = "creator" | "brand"

export interface Notice {
  id: string
  template: string
  // Ids and display texts; the keys depend on the template.
  payload: Record<string, string | undefined> | null
  createdAt: string
  // Always null on the Brand's notices, which have no read state.
  readAt: string | null
}

export const MY_NOTICES = "/v1/notifications/me/notices"
export const MARCA_NOTICES = "/v1/notifications/marca/notices"

// The last "mark as read" in flight. Opening a notice changes the page, and the
// next header lists the notices at once: the list waits for the mark, or the
// notice would come back unread.
let marking: Promise<unknown> = Promise.resolve()

// The latest 50, newest first, as the server sends them.
export async function listNotices(request: Request, side: NoticeSide) {
  if (side === "creator") await marking
  const page = await request<{ items?: Notice[] } | null>("GET", side === "creator" ? MY_NOTICES : MARCA_NOTICES)
  return page?.items ?? []
}

// Only the Creator's notices can be read; repeating keeps the first time.
export function markNoticeRead(request: Request, id: string) {
  const mark = request<void>("POST", `${MY_NOTICES}/${encodeURIComponent(id)}/read`)
  // A failed mark reaches its caller and never blocks the list.
  marking = mark.catch(() => undefined)
  return mark
}
