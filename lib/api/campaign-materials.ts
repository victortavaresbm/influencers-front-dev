// The support files of a Campaign's briefing, from gamification.
import { campaignPath } from "./campaigns"
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export interface CampaignMaterial {
  id: string
  fileName: string
  contentType: string
  sizeBytes: number
  url: string
}

export const MATERIAL_MAX_FILES = 10
export const MATERIAL_MAX_BYTES = 10 * 1024 * 1024

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
}

export const MATERIAL_ACCEPT = Object.keys(TYPES).map((extension) => `.${extension}`).join(",")

// By the name: browsers disagree on the type of the same file.
export const materialType = (name: string): string | undefined => TYPES[name.toLowerCase().split(".").pop() ?? ""]

export function materialError(file: { name: string; size: number }): string | null {
  if (!materialType(file.name)) return `${file.name}: formato não aceito. Vídeo ainda não entra.`
  if (file.size === 0) return `${file.name}: arquivo vazio.`
  if (file.size > MATERIAL_MAX_BYTES) return `${file.name}: passa de 10 MB.`
  return null
}

const materialsPath = (campaignId: string) => `${campaignPath(campaignId)}/materials`

export async function listMaterials(request: Request, campaignId: string) {
  const page = await request<{ items?: CampaignMaterial[] } | null>("GET", materialsPath(campaignId))
  return page?.items ?? []
}

export function uploadMaterial(request: Request, campaignId: string, file: File) {
  const body = new Blob([file], { type: materialType(file.name) })
  return request<CampaignMaterial>("POST", `${materialsPath(campaignId)}?fileName=${encodeURIComponent(file.name)}`, body)
}

export function deleteMaterial(request: Request, campaignId: string, id: string) {
  return request<void>("DELETE", `${materialsPath(campaignId)}/${encodeURIComponent(id)}`)
}
