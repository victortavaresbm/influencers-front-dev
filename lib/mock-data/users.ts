export function nameInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "??"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export type UserRole = "brand" | "creator"

export interface MockUser {
  id: string
  email: string
  password: string
  role: UserRole
  name: string
  avatar: string
  photo?: string
  organizationId: string
  organizationName: string
  orgLogo?: string
  orgTagline?: string
  plan?: string
}

export const ORG_LOGOS: Record<string, { logo: string; icon: string; tagline: string; color: string }> = {
  org1: {
    logo: "/logos/natura.svg",
    icon: "/logos/natura-icon.svg",
    tagline: "Bem estar bem",
    color: "#F47920",
  },
  org2: {
    logo: "/logos/magalu.svg",
    icon: "/logos/magalu-icon.svg",
    tagline: "Magazine Luiza",
    color: "#0086FF",
  },
  org3: {
    logo: "/logos/ifood.svg",
    icon: "/logos/ifood-icon.svg",
    tagline: "iFood · Tecnologia para comer",
    color: "#EA1D2C",
  },
}

// Real accounts come from Clerk; there are no demo users.
export const MOCK_USERS: MockUser[] = []
