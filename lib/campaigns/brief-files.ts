// The files the AI may read to fill a Campaign. Pure, for `node --test`.
export type BriefKind = "pdf" | "docx" | "xlsx" | "text" | "image" | "audio"

const MB = 1024 * 1024
export const BRIEF_MAX_FILES = 5
export const BRIEF_MAX_FILE_BYTES = 10 * MB
export const BRIEF_MAX_TOTAL_BYTES = 20 * MB

const KINDS: Record<string, BriefKind> = {
  pdf: "pdf",
  docx: "docx",
  xlsx: "xlsx",
  txt: "text",
  jpg: "image",
  jpeg: "image",
  png: "image",
  gif: "image",
  webp: "image",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
}

export const BRIEF_ACCEPT = Object.keys(KINDS).map((extension) => `.${extension}`).join(",")

const VIDEO = /\.(mp4|mov|avi|webm|mkv|m4v)$/i

export const extensionOf = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ""
export const briefKind = (name: string): BriefKind | null => KINDS[extensionOf(name)] ?? null

interface FileInfo {
  name: string
  size: number
}

export function briefFileError(file: FileInfo): string | null {
  if (VIDEO.test(file.name)) return `${file.name}: vídeo ainda não é aceito. Envie o roteiro em PDF, DOCX ou TXT, ou só o áudio.`
  if (/\.(xls|doc)$/i.test(file.name)) return `${file.name}: formato antigo do Office. Salve como XLSX, DOCX ou PDF.`
  if (!briefKind(file.name)) return `${file.name}: formato não aceito.`
  if (file.size === 0) return `${file.name}: arquivo vazio.`
  if (file.size > BRIEF_MAX_FILE_BYTES) return `${file.name}: passa de 10 MB.`
  return null
}

export function briefFilesError(files: FileInfo[]): string | null {
  if (files.length > BRIEF_MAX_FILES) return `Envie até ${BRIEF_MAX_FILES} arquivos.`
  const wrong = files.map(briefFileError).find((error) => error !== null)
  if (wrong) return wrong
  if (files.reduce((sum, file) => sum + file.size, 0) > BRIEF_MAX_TOTAL_BYTES) return "Os arquivos juntos passam de 20 MB."
  return null
}
