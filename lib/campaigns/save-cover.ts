// Sends the cropped cover to the gamification service, which stores it in R2.
// The cover needs a saved Campaign, and the wizard asks for it before the
// fields a save requires: without an id the cover waits ("pending") and the
// page sends it right after the first save. A failed upload leaves the draft
// as it was, so the Member can try again. Pure, for `node --test`.
import { ApiError, type HttpMethod } from "../api/client"
import { uploadCover } from "../api/campaigns"
import type { WizardDraft } from "../stores/campaigns"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type CoverResult =
  | { status: "saved"; id: string; version: number; coverUrl: string }
  // No Campaign yet: keep the image and send it after the first save.
  | { status: "pending" }
  // The upload failed; the draft keeps its version.
  | { status: "cover_failed"; message: string }
  // Another Member saved first.
  | { status: "conflict" }

const COVER_ERRORS: Record<string, string> = {
  cover_storage_unavailable: "Não foi possível guardar a capa agora. O resto do rascunho está salvo; tente enviar a capa de novo.",
  cover_too_large: "A capa passa de 5 MB. Escolha uma imagem menor.",
  cover_invalid_type: "A capa precisa ser JPEG, PNG ou WebP.",
}

export function coverErrorText(err: unknown): string | null {
  return err instanceof ApiError ? (COVER_ERRORS[err.code] ?? null) : null
}

export async function saveCover(request: Request, draft: WizardDraft, image: Blob): Promise<CoverResult> {
  const id = draft.campaignId
  const version = draft.version
  if (!id || version === undefined) return { status: "pending" }
  try {
    const cover = await uploadCover(request, id, version, image)
    return { status: "saved", id, version: cover.version, coverUrl: cover.coverUrl }
  } catch (err) {
    if (err instanceof ApiError && err.code === "campaign_version_conflict") return { status: "conflict" }
    const message = coverErrorText(err)
    if (message) return { status: "cover_failed", message }
    throw err
  }
}
