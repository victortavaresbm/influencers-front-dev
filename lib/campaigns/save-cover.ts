// Sends the cropped cover to the gamification service, which stores it in R2.
// The cover needs a saved Campaign: without an id the draft is saved first.
// A failed upload leaves the draft as it was, so the Member can try again.
// Pure, for `node --test`.
import { ApiError, type HttpMethod } from "../api/client"
import { uploadCover } from "../api/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { saveDraft, type SaveResult } from "./save-draft"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type CoverResult =
  | { status: "saved"; id: string; version: number; coverUrl: string }
  // The upload failed; id and version are the draft's as they stand now.
  | { status: "cover_failed"; id: string; version: number; message: string }
  | Exclude<SaveResult, { status: "saved" }>

const COVER_ERRORS: Record<string, string> = {
  cover_storage_unavailable: "Não foi possível guardar a capa agora. O resto do rascunho está salvo; tente enviar a capa de novo.",
  cover_too_large: "A capa passa de 5 MB. Escolha uma imagem menor.",
  cover_invalid_type: "A capa precisa ser JPEG, PNG ou WebP.",
}

export function coverErrorText(err: unknown): string | null {
  return err instanceof ApiError ? (COVER_ERRORS[err.code] ?? null) : null
}

export async function saveCover(request: Request, draft: WizardDraft, image: Blob): Promise<CoverResult> {
  let id = draft.campaignId
  let version = draft.version
  if (!id || version === undefined) {
    const saved = await saveDraft(request, draft)
    if (saved.status !== "saved") return saved
    id = saved.id
    version = saved.version
  }
  try {
    const cover = await uploadCover(request, id, version, image)
    return { status: "saved", id, version: cover.version, coverUrl: cover.coverUrl }
  } catch (err) {
    if (err instanceof ApiError && err.code === "campaign_version_conflict") return { status: "conflict" }
    const message = coverErrorText(err)
    if (message) return { status: "cover_failed", id, version, message }
    throw err
  }
}
