// Brand Settings → Integrations: networks with a real connection card above
// the generic list must not repeat there.
export const REAL_BRAND_INTEGRATIONS = ["youtube", "tiktok"] as const

export function genericIntegrations<T extends { id: string }>(items: readonly T[], role: string): T[] {
  return role === "brand" ? items.filter((i) => !(REAL_BRAND_INTEGRATIONS as readonly string[]).includes(i.id)) : [...items]
}
