import { redirect } from "next/navigation"
import { DISCOVERY_HREF } from "@/lib/discovery/routes"

export const instant = false

export default function DiscoveryIndexPage() {
  redirect(DISCOVERY_HREF)
}
