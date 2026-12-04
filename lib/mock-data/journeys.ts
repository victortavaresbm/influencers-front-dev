export type JourneyEventType =
  | "page_view"
  | "view_content"
  | "add_to_cart"
  | "begin_checkout"
  | "purchase"

export type PurchaseRole = "discovery" | "assist" | "conversion"

export type VisitorStatus = "visitor" | "cart" | "checkout" | "customer" | "abandoned"

export interface VisitorLocation {
  city: string
  state: string
  lat: number
  lng: number
}

export interface JourneyTouch {
  id: string
  creatorId: string
  creatorName: string
  creatorHandle: string
  creatorAvatar: string
  campaignId?: string
  campaignName?: string
  linkUrl: string
  referrer?: string
  at: string
}

export interface JourneyEvent {
  id: string
  type: JourneyEventType
  at: string
  page?: string
  productName?: string
  value?: number
  currency?: string
  touchId?: string
}

export interface PurchaseRoleEntry {
  creatorId: string
  creatorName: string
  creatorHandle: string
  creatorAvatar: string
  role: PurchaseRole
  touchAt: string
}

export interface JourneyOrder {
  id: string
  externalId: string
  value: number
  currency: string
  couponCode?: string
  couponCreatorId?: string
  confirmedByStore: boolean
  at: string
  roles: PurchaseRoleEntry[]
}

export interface Visitor {
  id: string
  organizationId: string
  emailHash?: string
  emailMasked?: string
  firstSeenAt: string
  lastSeenAt: string
  status: VisitorStatus
  location?: VisitorLocation
  touches: JourneyTouch[]
  events: JourneyEvent[]
  orders: JourneyOrder[]
}

// ── helpers ────────────────────────────────────────────────────────────────

export function visitorDisplayName(v: Visitor): string {
  if (v.emailMasked) return v.emailMasked
  return `Visitante ${v.id.slice(-4).toUpperCase()}`
}

export function latestTouch(v: Visitor): JourneyTouch | undefined {
  return [...v.touches].sort((a, b) => b.at.localeCompare(a.at))[0]
}

export function purchaseRoleFor(
  order: JourneyOrder,
  role: PurchaseRole
): PurchaseRoleEntry | undefined {
  return order.roles.find((r) => r.role === role)
}

// ── creator panorama aggregation ──────────────────────────────────────────

export interface CreatorJourneyStats {
  creatorId: string
  creatorName: string
  creatorHandle: string
  creatorAvatar: string
  visitorsBrought: number
  checkouts: number
  abandonments: number
  purchases: number
  revenueDiscovery: number
  revenueAssist: number
  revenueConversion: number
}

export function aggregateByCreator(visitors: Visitor[]): CreatorJourneyStats[] {
  const map = new Map<string, CreatorJourneyStats>()

  function ensure(touch: JourneyTouch): CreatorJourneyStats {
    if (!map.has(touch.creatorId)) {
      map.set(touch.creatorId, {
        creatorId: touch.creatorId,
        creatorName: touch.creatorName,
        creatorHandle: touch.creatorHandle,
        creatorAvatar: touch.creatorAvatar,
        visitorsBrought: 0,
        checkouts: 0,
        abandonments: 0,
        purchases: 0,
        revenueDiscovery: 0,
        revenueAssist: 0,
        revenueConversion: 0,
      })
    }
    return map.get(touch.creatorId)!
  }

  for (const visitor of visitors) {
    const seenCreators = new Set<string>()
    for (const touch of visitor.touches) {
      if (!seenCreators.has(touch.creatorId)) {
        ensure(touch).visitorsBrought++
        seenCreators.add(touch.creatorId)
      }
    }

    const hasCheckout = visitor.events.some((e) => e.type === "begin_checkout")
    const hasAbandon = visitor.status === "abandoned"
    const hasPurchase = visitor.status === "customer"

    for (const touch of visitor.touches) {
      const s = ensure(touch)
      if (hasCheckout) s.checkouts++
      if (hasAbandon) s.abandonments++
    }

    for (const order of visitor.orders) {
      for (const role of order.roles) {
        const s = map.get(role.creatorId) ?? ensure({
          id: `role-${role.creatorId}`,
          creatorId: role.creatorId,
          creatorName: role.creatorName,
          creatorHandle: role.creatorHandle,
          creatorAvatar: role.creatorAvatar,
          linkUrl: "",
          at: role.touchAt,
        })
        if (role.role === "discovery") { s.purchases++; s.revenueDiscovery += order.value }
        if (role.role === "assist") s.revenueAssist += order.value
        if (role.role === "conversion") s.revenueConversion += order.value
      }
    }
  }

  return [...map.values()].sort((a, b) => b.revenueConversion - a.revenueConversion)
}

export function formatBrl(value: number) {
  return `R$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function cityKey(city: string, state: string) {
  return `${city}|${state}`
}

export interface CityAccess {
  key: string
  city: string
  state: string
  lat: number
  lng: number
  visitors: number
  purchases: number
  revenue: number
}

export function aggregateByCity(visitors: Visitor[]): CityAccess[] {
  const map = new Map<string, CityAccess>()

  for (const visitor of visitors) {
    const location = visitor.location
    if (!location) continue
    const key = cityKey(location.city, location.state)
    const current = map.get(key) ?? {
      key,
      city: location.city,
      state: location.state,
      lat: location.lat,
      lng: location.lng,
      visitors: 0,
      purchases: 0,
      revenue: 0,
    }
    current.visitors += 1
    current.purchases += visitor.orders.length
    current.revenue += visitor.orders.reduce((sum, order) => sum + order.value, 0)
    map.set(key, current)
  }

  return [...map.values()].sort((a, b) => b.visitors - a.visitors || b.revenue - a.revenue)
}

// ── mock data ─────────────────────────────────────────────────────────────

// Visitor journeys have no backend yet.
export const VISITORS: Visitor[] = []
