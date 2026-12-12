// Sends the builder's media to identity, which keeps them in R2. An image
// goes through PUT …/images; a video or an audio goes straight to R2 with the
// URL identity signs, since the gateway cuts bodies at 5 MB. The Creator never
// sends files. The limits and types are identity's (internal/applicationform/media.go),
// so the builder refuses a file before sending it. Pure, for `node --test`.
import { ApiError, type HttpMethod } from "../api/client"
import { requestMediaUpload, uploadApplicationFormImage } from "../api/application-forms"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type MediaKind = "image" | "video" | "audio"

const MB = 1024 * 1024

export const MEDIA_MAX: Record<MediaKind, number> = { image: 5 * MB, video: 50 * MB, audio: 10 * MB }

const BY_TYPE: Record<string, MediaKind> = {
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
  "audio/x-m4a": "audio",
}

// Some browsers leave the type empty (M4A, mostly): the extension decides.
const BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
}

export function mediaType(file: { type: string; name: string }): { kind: MediaKind; contentType: string } | null {
  const contentType = BY_TYPE[file.type] ? file.type : BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""]
  return contentType ? { kind: BY_TYPE[contentType], contentType } : null
}

export type MediaProblem = "unsupported" | "too_large"

export function mediaProblem(file: File, accept: MediaKind[]): MediaProblem | null {
  const type = mediaType(file)
  if (!type || !accept.includes(type.kind)) return "unsupported"
  return file.size > MEDIA_MAX[type.kind] ? "too_large" : null
}

export type UploadResult =
  | { status: "uploaded"; url: string }
  | { status: "too_large"; kind: MediaKind }
  | { status: "unsupported" }
  // identity or R2 failed: the field keeps its value and the Member tries again.
  | { status: "failed" }

export async function uploadFormMedia(
  request: Request,
  formId: string,
  file: File,
  accept: MediaKind[],
  put: typeof fetch = fetch,
): Promise<UploadResult> {
  const type = mediaType(file)
  const problem = mediaProblem(file, accept)
  if (!type || problem === "unsupported") return { status: "unsupported" }
  if (problem === "too_large") return { status: "too_large", kind: type.kind }
  try {
    if (type.kind === "image") {
      const image = file.type === type.contentType ? file : new Blob([file], { type: type.contentType })
      return { status: "uploaded", url: (await uploadApplicationFormImage(request, formId, image)).publicUrl }
    }
    const signed = await requestMediaUpload(request, formId, type.kind, type.contentType, file.size)
    // The signature fixes the Content-Type and the size: R2 refuses any other.
    const res = await put(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": type.contentType }, body: file })
    return res.ok ? { status: "uploaded", url: signed.publicUrl } : { status: "failed" }
  } catch (err) {
    const code = err instanceof ApiError ? err.code : ""
    if (code === "application_form_media_too_large") return { status: "too_large", kind: type.kind }
    if (code === "application_form_media_unsupported") return { status: "unsupported" }
    return { status: "failed" }
  }
}
