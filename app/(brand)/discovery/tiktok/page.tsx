import { Suspense } from "react"
import { MetaDiscoveryScreen } from "@/components/meta-discovery/meta-discovery-screen"
import { Skeleton } from "@/components/ui/skeleton"

export const instant = false

// The Creators Search opened on the TikTok tab (TikTok One Creator Marketplace).
export default function TikTokDiscoveryPage() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-40" />}>
      <MetaDiscoveryScreen initialTikTok />
    </Suspense>
  )
}
