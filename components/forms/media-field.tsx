"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import { Film, Image as ImageIcon, Loader2, Music, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { mediaProblem, mediaType, type MediaKind, type UploadResult } from "@/lib/forms/media-upload"
import { isVideoSource, videoEmbed } from "@/lib/mock-data/form-site"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type Accept = "image" | "video" | "media" | "audio"

const KINDS: Record<Accept, MediaKind[]> = { image: ["image"], video: ["video"], media: ["image", "video"], audio: ["audio"] }
const localNames = new Map<string, string>()

// A form kept in identity sends its files to R2; without an uploader (demo
// logins) the field keeps the file in the browser, as before.
export type MediaUploader = (file: File, accept: MediaKind[]) => Promise<UploadResult>

const MediaUploadContext = createContext<MediaUploader | null>(null)

export const MediaUploadProvider = MediaUploadContext.Provider

export function MediaCover({
  src,
  className,
  playing = false,
}: {
  src: string
  className?: string
  playing?: boolean
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const node = videoRef.current
    if (!node || !playing) return
    const start = () => {
      void node.play().catch(() => {})
    }
    if (node.readyState >= 2) start()
    else node.addEventListener("loadeddata", start, { once: true })
    return () => node.removeEventListener("loadeddata", start)
  }, [playing, src])
  if (isVideoSource(src)) {
    return (
      <video
        ref={videoRef}
        key={src}
        src={src}
        autoPlay={playing}
        muted
        loop
        playsInline
        preload={playing ? "auto" : "metadata"}
        className={className}
      />
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={src} src={src} alt="" draggable={false} className={className} />
  )
}

export function MediaField({
  label,
  value,
  accept,
  onChange,
}: {
  label: string
  value: string
  accept: Accept
  onChange: (value: string) => void
}) {
  const { t } = useI18n()
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const [brokenFor, setBrokenFor] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const upload = useContext(MediaUploadContext)
  // The upload ends after later renders: it must patch the block as it is then.
  const latestOnChange = useRef(onChange)
  const mounted = useRef(true)
  useEffect(() => {
    latestOnChange.current = onChange
  })
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const local = isLocalMedia(value)
  const preview = previewKind(value, accept)
  const broken = brokenFor === value
  const hint = t(HINT[accept])

  async function applyFile(file: File | undefined) {
    if (!file || uploading) return
    const problem = fileProblem(file, accept)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    if (upload) {
      setUploading(true)
      const result = await upload(file, KINDS[accept])
      if (!mounted.current) return
      setUploading(false)
      if (result.status === "uploaded") latestOnChange.current(result.url)
      else setError(result.status === "failed" ? "forms.mediaUploadFailed" : invalidKey(accept, mediaType(file)?.kind))
      return
    }
    if (mediaType(file)?.kind !== "image") {
      const url = URL.createObjectURL(file)
      localNames.set(url, file.name)
      onChange(url)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      localNames.set(url, file.name)
      onChange(url)
    }
    reader.onerror = () => setError(invalidKey(accept, "image"))
    reader.readAsDataURL(file)
  }

  return (
    <div className="space-y-1.5 p-0.5">
      <Label>{label}</Label>
      {preview && !broken ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-muted">
          <Preview value={value} kind={preview} onBroken={() => setBrokenFor(value)} />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-1.5 right-1.5 bg-background/80"
            aria-label={t("forms.mediaRemove")}
            onClick={() => {
              setError(null)
              onChange("")
            }}
          >
            <X />
          </Button>
        </div>
      ) : null}
      {local ? (
        <p className="truncate text-xs text-muted-foreground">{localNames.get(value) || t("forms.mediaLocal")}</p>
      ) : null}
      <label
        tabIndex={0}
        aria-busy={uploading}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-3 py-4 text-center outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          dragging ? "border-foreground bg-muted" : "border-input bg-background hover:bg-muted/60",
        )}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          event.currentTarget.querySelector("input")?.click()
        }}
        onDragEnter={(event) => {
          if (!hasFiles(event)) return
          event.preventDefault()
          setDragging(true)
        }}
        onDragOver={(event) => {
          if (!hasFiles(event)) return
          event.preventDefault()
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget
          if (next instanceof Node && event.currentTarget.contains(next)) return
          setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void applyFile(event.dataTransfer.files?.[0])
        }}
      >
        <span className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
          {uploading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : dragging ? (
            <Upload className="size-4" />
          ) : accept === "video" ? (
            <Film className="size-4" />
          ) : accept === "audio" ? (
            <Music className="size-4" />
          ) : (
            <ImageIcon className="size-4" />
          )}
        </span>
        <span className="text-xs font-medium text-foreground">
          {uploading ? t("forms.mediaUploading") : dragging ? t("forms.mediaDrop") : t("forms.mediaUpload")}
        </span>
        <span className="text-[11px] leading-snug text-muted-foreground">{hint}</span>
        <input
          type="file"
          accept={acceptAttr(accept)}
          tabIndex={-1}
          disabled={uploading}
          className="sr-only"
          aria-label={t("forms.mediaUpload")}
          onChange={(event) => {
            void applyFile(event.target.files?.[0])
            event.target.value = ""
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground">{t("forms.mediaOrLink")}</p>
      <Input
        value={local ? "" : value}
        spellCheck={false}
        placeholder={accept === "video" ? "https://youtube.com/watch?v=…" : "https://"}
        aria-label={t("forms.mediaLink")}
        onChange={(event) => {
          const next = event.target.value
          if (!next && local) return
          setError(null)
          onChange(next)
        }}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {t(error)}
        </p>
      ) : null}
    </div>
  )
}

function Preview({ value, kind, onBroken }: { value: string; kind: "image" | "iframe" | "file" | "audio"; onBroken: () => void }) {
  const { t } = useI18n()
  if (kind === "audio") {
    return <audio key={value} src={value} controls className="w-full" onError={onBroken} />
  }
  if (kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img key={value} src={value} alt="" className="max-h-36 w-full object-cover" onError={onBroken} />
    )
  }
  const embed = videoEmbed(value)
  if (kind === "iframe" && embed?.kind === "iframe") {
    return <iframe key={embed.src} title={t("forms.block.video")} src={embed.src} className="aspect-video w-full border-0" />
  }
  if (embed?.kind === "file") {
    return <video key={embed.src} src={embed.src} controls className="max-h-36 w-full bg-black" onError={onBroken} />
  }
  return null
}

function previewKind(value: string, accept: Accept): "image" | "iframe" | "file" | "audio" | null {
  if (!value.trim()) return null
  if (accept === "audio") return value.startsWith("blob:") || /^https?:\/\//i.test(value) ? "audio" : null
  const asVideo = accept === "video" || (accept === "media" && isVideoSource(value))
  if (!asVideo) {
    if (value.startsWith("data:image/") || /^https?:\/\//i.test(value)) return "image"
    return null
  }
  return videoEmbed(value)?.kind ?? null
}

function acceptAttr(accept: Accept) {
  const image = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
  const video = "video/mp4,video/webm,.mp4,.webm"
  if (accept === "image") return image
  if (accept === "video") return video
  if (accept === "audio") return "audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a"
  return `${image},${video}`
}

const HINT: Record<Accept, MessageKey> = {
  image: "forms.mediaImageHint",
  video: "forms.mediaVideoHint",
  media: "forms.mediaBothHint",
  audio: "forms.mediaAudioHint",
}

function invalidKey(accept: Accept, kind: MediaKind | undefined): MessageKey {
  if (accept === "audio") return "forms.mediaAudioInvalid"
  if (accept === "video") return "forms.mediaVideoInvalid"
  if (accept === "image") return "forms.mediaImageInvalid"
  // Image or video: a file of a known kind names that kind's limit.
  return kind === "image" ? "forms.mediaImageInvalid" : kind === "video" ? "forms.mediaVideoInvalid" : "forms.mediaInvalid"
}

function isLocalMedia(value: string) {
  return value.startsWith("blob:") || value.startsWith("data:")
}

function hasFiles(event: React.DragEvent) {
  return Array.from(event.dataTransfer.types).includes("Files")
}

// The same types and limits as identity, with or without an uploader.
function fileProblem(file: File, accept: Accept): MessageKey | null {
  return mediaProblem(file, KINDS[accept]) ? invalidKey(accept, mediaType(file)?.kind) : null
}
