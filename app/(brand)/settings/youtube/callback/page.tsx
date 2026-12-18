import { Suspense } from "react"
import { YouTubeCallback } from "@/components/meta-discovery/youtube-callback"
import { Skeleton } from "@/components/ui/skeleton"

export const instant = false

export default function YouTubeCallbackPage() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-40" />}>
      <YouTubeCallback />
    </Suspense>
  )
}
