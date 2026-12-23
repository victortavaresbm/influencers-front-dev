// The Brand's saved lists of Creators, from gamification.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const CREATOR_LISTS = "/v1/gamification/marca/creator-lists"
export const MAX_INVITES = 500

export interface CreatorList {
  id: string
  name: string
  creatorIds: string[]
  createdAt: string
}

export async function listCreatorLists(request: Request) {
  const page = await request<{ items?: CreatorList[] } | null>("GET", CREATOR_LISTS)
  return page?.items ?? []
}

export function createCreatorList(request: Request, name: string, creatorIds: string[]) {
  return request<CreatorList>("POST", CREATOR_LISTS, { name, creatorIds })
}

export function deleteCreatorList(request: Request, id: string) {
  return request<void>("DELETE", `${CREATOR_LISTS}/${encodeURIComponent(id)}`)
}

// Adds ids without repeating, keeping the order, up to the Campaign's limit.
export function addInvites(current: string[], added: string[]) {
  return [...new Set([...current, ...added])].slice(0, MAX_INVITES)
}
