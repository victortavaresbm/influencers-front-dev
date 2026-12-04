export const MEMBER_PROFILES = ["creator", "affiliate", "researcher", "ambassador"] as const
export type MemberProfile = (typeof MEMBER_PROFILES)[number]

export const REQUIREMENT_KINDS = ["publications", "score", "sales"] as const
export type RequirementKind = (typeof REQUIREMENT_KINDS)[number]

export const REWARD_KINDS = [
  "commission_percent",
  "fixed_commission",
  "fixed_value",
  "voucher",
  "commissioned_voucher",
  "first_sale_commission",
  "none",
] as const
export type RewardKind = (typeof REWARD_KINDS)[number]

export interface LevelRequirement {
  kind: RequirementKind
  enabled: boolean
  quantity: number
}

export interface LevelReward {
  kind: RewardKind
  enabled: boolean
  amount: number
}

export interface CreatorLevel {
  id: string
  name: string
  requirements: LevelRequirement[]
  rewards: LevelReward[]
}

export interface CreatorLevelGroup {
  id: string
  name: string
  profiles: MemberProfile[]
  levels: CreatorLevel[]
}

export function rewardUnit(kind: RewardKind): "percent" | "money" | "none" {
  if (kind === "none") return "none"
  if (kind === "commission_percent" || kind === "commissioned_voucher" || kind === "first_sale_commission") {
    return "percent"
  }
  return "money"
}

export function requirements(values: Partial<Record<RequirementKind, number>>): LevelRequirement[] {
  return REQUIREMENT_KINDS.map((kind) => ({
    kind,
    enabled: values[kind] != null,
    quantity: values[kind] ?? 0,
  }))
}

export function rewards(values: Partial<Record<RewardKind, number>>): LevelReward[] {
  const lost = values.none != null
  return REWARD_KINDS.map((kind) => ({
    kind,
    enabled: lost ? kind === "none" : values[kind] != null,
    amount: kind === "none" ? 0 : (values[kind] ?? 0),
  }))
}

export function normalizeLevel(level: CreatorLevel): CreatorLevel {
  return {
    ...level,
    requirements: REQUIREMENT_KINDS.map(
      (kind) => level.requirements.find((item) => item.kind === kind) ?? { kind, enabled: false, quantity: 0 }
    ),
    rewards: REWARD_KINDS.map(
      (kind) => level.rewards.find((item) => item.kind === kind) ?? { kind, enabled: false, amount: 0 }
    ),
  }
}

// A Marca starts with no level group; it creates its own in Configurações.
export const INITIAL_CREATOR_LEVEL_GROUPS: CreatorLevelGroup[] = []
