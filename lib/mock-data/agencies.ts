export interface Agency {
  id: string
  name: string
  email: string
}

export const AGENCIES: Agency[] = []

export function agencyById(id: string | undefined) {
  if (!id) return undefined
  return AGENCIES.find((agency) => agency.id === id)
}
