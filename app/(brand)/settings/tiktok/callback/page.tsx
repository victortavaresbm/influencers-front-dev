import { Suspense } from "react"
import { TikTokCallback } from "@/components/tiktok-discovery/tiktok-callback"
import { Skeleton } from "@/components/ui/skeleton"

export const instant = false

export default function TikTokCallbackPage() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-40" />}>
      <TikTokCallback />
    </Suspense>
  )
}
