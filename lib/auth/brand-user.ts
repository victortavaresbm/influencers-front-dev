import { REAL_USER_PREFIX } from "../api/clerk"
import { nameInitials, type MockUser } from "../mock-data/users"
import type { MyBrand } from "../api/me"

export interface ClerkAccount {
  id: string
  name: string
  email: string
  photo?: string
}

// The real account as the app's user: its organization is the active Marca
// (empty until one is picked), never a demo brand, and it has no demo Plan.
export function toBrandUser(account: ClerkAccount, marcaId: string | null): MockUser {
  return {
    id: REAL_USER_PREFIX + account.id,
    email: account.email,
    password: "",
    role: "brand",
    name: account.name,
    avatar: nameInitials(account.name),
    photo: account.photo,
    organizationId: marcaId ?? "",
    organizationName: "",
    orgLogo: undefined,
    plan: undefined,
  }
}

export function withBrand(user: MockUser, brand: MyBrand | null): MockUser {
  return {
    ...user,
    organizationId: brand?.id.toLowerCase() ?? "",
    organizationName: brand ? brand.branding.name || brand.name : "",
    orgLogo: brand?.branding.logoUrl || undefined,
  }
}

export function isRealUser(user: MockUser | null | undefined) {
  return Boolean(user?.id.startsWith(REAL_USER_PREFIX))
}

// The same account in the Creator app: a Creator acts outside any Marca.
export function toCreatorUser(user: MockUser): MockUser {
  return { ...user, role: "creator", organizationId: "", organizationName: "", orgLogo: undefined, plan: undefined }
}
