import { redirect } from "next/navigation"
import { DISCOVERY_HREF } from "@/lib/discovery/routes"

export const instant = false

// The demo search per platform is gone: every platform goes to the real one.
export default function DiscoveryPlatformPage() {
  redirect(DISCOVERY_HREF)
}
