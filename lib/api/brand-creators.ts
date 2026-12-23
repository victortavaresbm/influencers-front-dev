// The Brand's Creators as identity names them (GET /v1/identity/marca/creators):
// turns the Creator ids other services keep into names. Pure, so it runs under
// `node --test` without Next. Name and handles are personal data: keep them in
// the screen's state only.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export interface BrandCreator {
  id: string
  // Empty after the account is deleted.
  name: string
  handles: Record<string, string>
  // Absent when there never was a Vínculo.
  linkStatus?: "active" | "ended"
}

const MAX_IDS = 100

// Only the Creators the Brand can see come back; an unknown id is left out.
export async function brandCreatorsByIds(request: Request, ids: string[]): Promise<BrandCreator[]> {
  const unique = [...new Set(ids)]
  const creators: BrandCreator[] = []
  for (let start = 0; start < unique.length; start += MAX_IDS) {
    const chunk = unique.slice(start, start + MAX_IDS)
    const page = await request<{ creators: BrandCreator[] }>(
      "GET",
      `/v1/identity/marca/creators?ids=${chunk.map(encodeURIComponent).join(",")}&limit=${MAX_IDS}`,
    )
    creators.push(...(page?.creators ?? []))
  }
  return creators
}

const MAX_PAGES = 10

// Newest first, up to 1000. `complete` false: the Brand has more than that.
export async function listBrandCreators(request: Request): Promise<{ creators: BrandCreator[]; complete: boolean }> {
  const creators: BrandCreator[] = []
  let cursor: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const next: { creators?: BrandCreator[]; nextCursor?: string } | null = await request(
      "GET",
      `/v1/identity/marca/creators?limit=${MAX_IDS}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    )
    creators.push(...(next?.creators ?? []))
    cursor = next?.nextCursor
    if (!cursor) return { creators, complete: true }
  }
  return { creators, complete: false }
}

// The list also brings who only applied and whose Vínculo ended.
export function linkedCreators(creators: BrandCreator[]) {
  return creators.filter((creator) => creator.linkStatus === "active")
}

export function creatorHandle(creator: BrandCreator) {
  return Object.values(creator.handles ?? {})[0] ?? ""
}

export function creatorLabel(creator: BrandCreator) {
  return creator.name.trim() || creatorHandle(creator) || "Conta excluída"
}
