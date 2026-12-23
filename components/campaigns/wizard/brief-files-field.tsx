"use client"

import { useRef, useState } from "react"
import { FileText, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BRIEF_ACCEPT, BRIEF_MAX_FILES, briefFilesError } from "@/lib/campaigns/brief-files"
import { fileSize } from "@/lib/file-size"
import { cn } from "@/lib/utils"

// Many Campaigns only have a sales video as their site: the briefing file
// gives the AI something to read.
export function BriefFilesField({ files, onChange, disabled }: { files: File[]; onChange: (files: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState(false)

  const add = (picked: File[]) => {
    if (disabled || picked.length === 0) return
    const known = new Set(files.map((file) => `${file.name}-${file.size}`))
    const next = [...files, ...picked.filter((file) => !known.has(`${file.name}-${file.size}`))]
    const problem = briefFilesError(next)
    setError(problem)
    if (!problem) onChange(next)
  }

  return (
    <div className="max-w-xl space-y-2">
      <p className="text-sm font-medium text-zinc-900">
        Arquivos para a IA analisar <span className="font-normal text-zinc-500">Opcional</span>
      </p>
      <div
        className={cn("rounded-xl border border-dashed p-4 text-center transition-colors", over ? "border-zinc-900 bg-zinc-100" : "border-zinc-300 bg-white")}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          add([...event.dataTransfer.files])
        }}
      >
        <input
          ref={input}
          type="file"
          multiple
          accept={BRIEF_ACCEPT}
          className="sr-only"
          aria-label="Arquivos para a IA analisar"
          disabled={disabled}
          onChange={(event) => {
            add([...(event.target.files ?? [])])
            event.target.value = ""
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          <Upload />
          Escolher arquivos
        </Button>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Briefing, apresentação, catálogo ou áudio. PDF, DOCX, XLSX, TXT, JPG, PNG, GIF, WEBP, MP3, WAV ou OGG. Até {BRIEF_MAX_FILES} arquivos de 10 MB, 20 MB no total. Vídeo ainda não.
        </p>
      </div>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      {files.length > 0 ? (
        <ul className="space-y-1.5">
          {files.map((file) => (
            <li key={`${file.name}-${file.size}`} className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm">
              <FileText className="size-4 shrink-0 text-zinc-500" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-xs text-zinc-500">{fileSize(file.size)}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${file.name}`} disabled={disabled} onClick={() => {
                setError(null)
                onChange(files.filter((item) => item !== file))
              }}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
