// Reads the text of a DOCX or XLSX: both are ZIP files with XML inside.
// Server only (node:zlib). Pure, for `node --test`.
import { inflateRawSync } from "node:zlib"

const CENTRAL_ENTRY = 0x02014b50
const END_OF_CENTRAL = 0x06054b50
// What one entry may unpack to: a small ZIP can hide gigabytes.
const MAX_ENTRY_BYTES = 8 * 1024 * 1024
const MAX_SHEETS = 10

function endOfCentral(zip: Buffer) {
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 65_557); at -= 1) {
    if (zip.readUInt32LE(at) === END_OF_CENTRAL) return at
  }
  throw new Error("not a zip")
}

function readEntries(zip: Buffer, wanted: (name: string) => boolean) {
  const end = endOfCentral(zip)
  const count = zip.readUInt16LE(end + 10)
  let at = zip.readUInt32LE(end + 16)
  const entries = new Map<string, string>()
  for (let index = 0; index < count && zip.readUInt32LE(at) === CENTRAL_ENTRY; index += 1) {
    const method = zip.readUInt16LE(at + 10)
    const size = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength)
    const local = zip.readUInt32LE(at + 42)
    if (wanted(name)) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const packed = zip.subarray(start, start + size)
      if (method !== 0 && method !== 8) throw new Error("unknown compression")
      const data = method === 8 ? inflateRawSync(packed, { maxOutputLength: MAX_ENTRY_BYTES }) : packed
      entries.set(name, data.toString("utf8"))
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return entries
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }

function plain(xml: string) {
  return xml
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, decimal, hex, name) => {
      const code = decimal ? Number(decimal) : hex ? parseInt(hex, 16) : null
      if (code !== null) return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""
      return ENTITY[name] ?? all
    })
}

export function docxText(file: Buffer) {
  const xml = readEntries(file, (name) => name === "word/document.xml").get("word/document.xml")
  if (xml === undefined) throw new Error("no document")
  return plain(xml.replace(/<w:tab\b[^>]*>/g, "\t").replace(/<w:br\b[^>]*>|<\/w:p>/g, "\n"))
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

const texts = (xml: string) => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => plain(match[1])).join("")

export function xlsxText(file: Buffer) {
  const entries = readEntries(file, (name) => name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
  const shared = [...(entries.get("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => texts(match[1]))
  const sheets = [...entries.keys()]
    .filter((name) => name.startsWith("xl/worksheets/"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .slice(0, MAX_SHEETS)
  if (sheets.length === 0) throw new Error("no sheet")
  return sheets
    .map((name) =>
      [...entries.get(name)!.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)]
        .map((row) =>
          [...row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
            .map(([, attributes, body = ""]) => {
              if (/\bt="inlineStr"/.test(attributes)) return texts(body)
              const value = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? ""
              return /\bt="s"/.test(attributes) ? (shared[Number(value)] ?? "") : plain(value)
            })
            .filter(Boolean)
            .join(" | "))
        .filter(Boolean)
        .join("\n"))
    .filter(Boolean)
    .join("\n\n")
    .trim()
}
