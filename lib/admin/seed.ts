// Base data for a fresh environment: terms in force, coin prices and offers,
// and one Marca released with every Module and coins to spend. Each step runs on its
// own: one that fails, or finds the data already there, never stops the rest.
// Pure, so it runs under `node --test` without Next.
import { ApiError, type ApiContext } from "../api/client"
import { cnpjCharacters } from "../validation/cnpj"
import {
  MODULE_KEYS,
  adminApi,
  configureAndRelease,
  type AdminBrand,
  type BillingSetupInput,
  type CoinOffer,
  type CoinOfferInput,
  type CoinPrice,
  type CreateBrandInput,
  type MemberInvitation,
  type MemberRole,
  type TermsVersion,
  type TermsVersionInput,
} from "../api/admin"

export interface SeedInput {
  terms: TermsVersionInput | null
  coinPrices: CoinPrice[]
  plans: CoinOfferInput[]
  packs: CoinOfferInput[]
  brand: CreateBrandInput | null
  // Saved before the release, with the Marca's CNPJ.
  billing: Omit<BillingSetupInput, "cnpj">
  // Released with every Module; off, with the Plan's Modules.
  enableAllModules: boolean
  // Credited to the new Marca, expiring in a year. 0 skips it.
  brandCoins: number
  members: { email: string; role: MemberRole }[]
}

export type SeedStatus = "done" | "exists" | "failed" | "skipped"

export interface SeedStep {
  key: string
  label: string
  status: SeedStatus
  code?: string
}

// What each step created, for the panel's registry.
export interface SeedCreated {
  terms?: TermsVersion
  coinPrices: CoinPrice[]
  offers: (CoinOffer & { kind: "plan" | "pack" })[]
  brand?: AdminBrand
  released: boolean
  invitations: MemberInvitation[]
}

// Answers that mean "already there": the step is not an error.
const ALREADY_THERE = new Set(["terms_version_exists", "brand_address_taken", "cnpj_taken"])

export function defaultSeed(ownerEmail: string, today = new Date()): SeedInput {
  const month = today.toISOString().slice(0, 7)
  return {
    terms: { version: month, termsUrl: "https://example.com/termos", privacyUrl: "https://example.com/privacidade" },
    coinPrices: [{ action: "creator_profile_open", priceCoins: 8 }],
    plans: [
      { name: "Plano Essencial", priceCents: 9900, coins: 500 },
      { name: "Plano Pro", priceCents: 29900, coins: 2000 },
    ],
    packs: [
      { name: "Pacote 100", priceCents: 2900, coins: 100 },
      { name: "Pacote 500", priceCents: 11900, coins: 500 },
    ],
    // Synthetic CNPJ with valid check digits.
    brand: { name: "Marca Demo", address: "marca-demo", primaryColor: "#111111", ownerEmail, cnpj: "11.222.333/0001-81" },
    // Synthetic billing; it only starts in a year.
    billing: { amountCents: 9900, platformFeeRate: 0.1, billingStartsOn: inOneYear(today).slice(0, 10), legalName: "Marca Demo Ltda", billingEmail: "financeiro@example.com" },
    enableAllModules: true,
    brandCoins: 1000,
    members: [],
  }
}

function inOneYear(now: Date) {
  const date = new Date(now)
  date.setFullYear(date.getFullYear() + 1)
  return date.toISOString()
}

export async function runSeed(
  ctx: ApiContext,
  input: SeedInput,
  onStep: (step: SeedStep) => void = () => {},
  fetchImpl: typeof fetch = fetch,
  now = new Date(),
  wait?: (ms: number) => Promise<void>
): Promise<{ steps: SeedStep[]; created: SeedCreated }> {
  const steps: SeedStep[] = []
  const created: SeedCreated = { coinPrices: [], offers: [], released: false, invitations: [] }

  const report = (step: SeedStep) => {
    steps.push(step)
    onStep(step)
  }
  const run = async <T>(key: string, label: string, call: () => Promise<T>): Promise<T | undefined> => {
    try {
      const result = await call()
      report({ key, label, status: "done" })
      return result
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "unexpected_error"
      report({ key, label, status: ALREADY_THERE.has(code) ? "exists" : "failed", code })
      return undefined
    }
  }
  const skip = (key: string, label: string) => report({ key, label, status: "skipped" })

  if (input.terms) {
    const terms = input.terms
    created.terms = await run("terms", `Termos ${terms.version}`, () => adminApi.publishTerms(ctx, terms, fetchImpl))
  }

  for (const price of input.coinPrices) {
    const stored = await run(`price:${price.action}`, `Preço de ${price.action}`, () => adminApi.setCoinPrice(ctx, price, fetchImpl))
    if (stored) created.coinPrices.push(stored)
  }

  for (const [kind, offers] of [["plan", input.plans], ["pack", input.packs]] as const) {
    for (const offer of offers) {
      const stored = await run(`${kind}:${offer.name}`, offer.name, () => adminApi.createOffer(ctx, kind, offer, fetchImpl))
      if (stored) created.offers.push({ ...stored, kind })
    }
  }

  if (!input.brand) return { steps, created }
  const brandInput = input.brand
  const brand = await run("brand", `Marca ${brandInput.name}`, () => adminApi.createBrand(ctx, brandInput, fetchImpl))
  created.brand = brand

  // The rest acts on the new Marca: without its id there is nothing to do.
  const releaseLabel = input.enableAllModules ? "Cobrança e liberação com todos os Módulos" : "Cobrança e liberação"
  if (!brand) {
    skip("release", releaseLabel)
    if (input.brandCoins > 0) skip("coins", `${input.brandCoins} moedas`)
    for (const member of input.members) skip(`member:${member.email}`, `Convite ${member.email}`)
    return { steps, created }
  }

  const release = await run("release", releaseLabel, () =>
    configureAndRelease(
      ctx,
      brand.id,
      { ...input.billing, cnpj: cnpjCharacters(brandInput.cnpj) },
      { plan: brandInput.plan ?? "", ...(input.enableAllModules && { modules: [...MODULE_KEYS] }) },
      fetchImpl,
      wait
    )
  )
  if (release) {
    created.released = true
    brand.plan = release.plan
    brand.modules = release.modules
  }

  if (input.brandCoins > 0) {
    await run("coins", `${input.brandCoins} moedas`, () =>
      adminApi.adjustCoins(ctx, brand.id, { amountCoins: input.brandCoins, reason: "Base de desenvolvimento", expiresAt: inOneYear(now) }, fetchImpl)
    )
  }

  for (const member of input.members) {
    // The gateway refuses members until the release.
    if (!created.released) {
      skip(`member:${member.email}`, `Convite ${member.email}`)
      continue
    }
    const invitation = await run(`member:${member.email}`, `Convite ${member.email}`, () => adminApi.inviteMember(ctx, brand.id, member, fetchImpl))
    if (invitation) created.invitations.push(invitation)
  }

  return { steps, created }
}
