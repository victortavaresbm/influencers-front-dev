// The Brand's Members as the identity answers them (GET /v1/identity/marca/members,
// identity PR #179). `id` is the member_id the onboarding PUT expects in
// managerMemberId. Pure, so it runs under `node --test` without Next.
import type { HttpMethod } from "./client"

export interface BrandMember {
  id: string
  userId: string
  role: string
  name: string
}

export const MARCA_MEMBERS = "/v1/identity/marca/members"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export async function listBrandMembers(request: Request): Promise<BrandMember[]> {
  const page = await request<{ members?: BrandMember[] }>("GET", MARCA_MEMBERS)
  return page?.members ?? []
}

// Name and (translated) role of each Member. A saved id the list does not carry (a Member
// who left) stays selectable, shown by its id, so saving does not drop it silently.
export function memberOptions(members: BrandMember[], selected: string, roleLabel: (role: string) => string = (role) => role): { value: string; label: string }[] {
  const options = members.map((member) => ({ value: member.id, label: member.role ? `${member.name} · ${roleLabel(member.role)}` : member.name }))
  if (selected && !options.some((option) => option.value === selected)) options.push({ value: selected, label: selected })
  return options
}
