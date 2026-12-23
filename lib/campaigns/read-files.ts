import { briefKind, extensionOf } from "@/lib/campaigns/brief-files"
import { docxText, xlsxText } from "@/lib/campaigns/office-text"

const MAX_TEXT = 40_000
const IMAGE_TYPE: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" }

export type ModelPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } }

export interface BriefFilesRead {
  text: string
  // PDFs and images: the model reads them itself.
  parts: ModelPart[]
  // Names of the files nobody could read.
  unread: string[]
}

async function transcribe(data: Buffer, format: string, key: string) {
  const response = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENROUTER_TRANSCRIPTION_MODEL || "openai/whisper-1",
      input_audio: { data: data.toString("base64"), format },
    }),
    signal: AbortSignal.timeout(55_000),
  })
  if (!response.ok) throw new Error(`transcription ${response.status}`)
  const { text } = (await response.json()) as { text?: string }
  if (!text?.trim()) throw new Error("empty transcription")
  return text
}

async function readOne(file: File, key: string): Promise<{ text?: string; part?: ModelPart }> {
  const data = Buffer.from(await file.arrayBuffer())
  const extension = extensionOf(file.name)
  switch (briefKind(file.name)) {
    case "pdf":
      if (!data.subarray(0, 1024).includes("%PDF-")) throw new Error("not a pdf")
      return { part: { type: "file", file: { filename: file.name, file_data: `data:application/pdf;base64,${data.toString("base64")}` } } }
    case "image":
      return { part: { type: "image_url", image_url: { url: `data:${IMAGE_TYPE[extension]};base64,${data.toString("base64")}` } } }
    case "docx":
      return { text: docxText(data) }
    case "xlsx":
      return { text: xlsxText(data) }
    case "text":
      return { text: data.toString("utf8") }
    case "audio":
      return { text: await transcribe(data, extension, key) }
    default:
      throw new Error("unknown kind")
  }
}

// One unreadable file never stops the others.
export async function readBriefFiles(files: File[], key: string): Promise<BriefFilesRead> {
  const results = await Promise.all(files.map(async (file) => {
    try {
      const { text, part } = await readOne(file, key)
      if (!part && !text?.trim()) throw new Error("no text")
      return { name: file.name, text, part }
    } catch (error) {
      console.error("[autofill] could not read a file", briefKind(file.name), error instanceof Error ? error.message : error)
      return { name: file.name, failed: true as const }
    }
  }))
  return {
    text: results.flatMap((item) => ("text" in item && item.text ? [`Arquivo ${item.name}:\n${item.text.trim()}`] : [])).join("\n\n").slice(0, MAX_TEXT),
    parts: results.flatMap((item) => ("part" in item && item.part ? [item.part] : [])),
    unread: results.flatMap((item) => ("failed" in item ? [item.name] : [])),
  }
}
