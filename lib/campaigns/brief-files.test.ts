import assert from "node:assert/strict"
import { test } from "node:test"
import { deflateRawSync } from "node:zlib"
import { briefFileError, briefFilesError, briefKind } from "./brief-files"
import { docxText, xlsxText } from "./office-text"

function zip(files: Record<string, string>) {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(content))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(name.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(offset, 42)
    locals.push(local, Buffer.from(name), data)
    central.push(entry, Buffer.from(name))
    offset += 30 + name.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

test("reads the paragraphs of a DOCX", () => {
  const file = zip({ "word/document.xml": "<w:document><w:p><w:r><w:t>Campanha</w:t></w:r><w:r><w:t> de verão &amp; praia</w:t></w:r></w:p><w:p><w:t>Público: 18&#45;34</w:t></w:p></w:document>" })
  assert.equal(docxText(file), "Campanha de verão & praia\nPúblico: 18-34")
})

test("reads the cells of an XLSX, shared, inline and numeric", () => {
  const file = zip({
    "xl/sharedStrings.xml": "<sst><si><t>Meta</t></si><si><r><t>Ven</t></r><r><t>das</t></r></si></sst>",
    "xl/worksheets/sheet1.xml": '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"/><c r="C1" t="s"><v>1</v></c></row><row r="2"><c t="inlineStr"><is><t>Total</t></is></c><c><v>800</v></c></row></sheetData>',
  })
  assert.equal(xlsxText(file), "Meta | Vendas\nTotal | 800")
})

test("refuses what is not a ZIP and what unpacks too big", () => {
  assert.throws(() => docxText(Buffer.from("not a zip at all, just some text here")))
  assert.throws(() => docxText(zip({ "word/document.xml": "a".repeat(9 * 1024 * 1024) })))
  assert.throws(() => xlsxText(zip({ "word/document.xml": "a" })))
})

test("video, old Office and large files are refused with the reason", () => {
  assert.match(briefFileError({ name: "vsl.MP4", size: 1 }) ?? "", /vídeo/)
  assert.match(briefFileError({ name: "plano.xls", size: 1 }) ?? "", /XLSX/)
  assert.match(briefFileError({ name: "a.exe", size: 1 }) ?? "", /não aceito/)
  assert.match(briefFileError({ name: "a.pdf", size: 11 * 1024 * 1024 }) ?? "", /10 MB/)
  assert.match(briefFileError({ name: "a.pdf", size: 0 }) ?? "", /vazio/)
  assert.equal(briefFileError({ name: "Briefing Final.PDF", size: 100 }), null)
  assert.equal(briefKind("voz.ogg"), "audio")
})

test("limits how many files and their total", () => {
  const file = { name: "a.pdf", size: 9 * 1024 * 1024 }
  assert.match(briefFilesError([file, file, file]) ?? "", /20 MB/)
  assert.match(briefFilesError(Array(6).fill({ name: "a.txt", size: 1 })) ?? "", /até 5/)
  assert.equal(briefFilesError([file, file]), null)
})
