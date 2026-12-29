"use client"
import { useState } from "react"
import { CheckCircle2, CircleSlash, Loader2, TriangleAlert, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Field, Section, useAdminAction } from "@/components/admin/admin-ui"
import { brandProblems, termsProblems, toBrandAddress } from "@/lib/api/admin"
import { defaultSeed, runSeed, type SeedInput, type SeedStep } from "@/lib/admin/seed"
import { formatBrl } from "@/lib/format"
import { useAdminRegistry } from "@/lib/stores/admin"
import { useAuthStore } from "@/lib/stores/auth"

const STATUS: Record<SeedStep["status"], { icon: typeof CheckCircle2; label: string; className: string }> = {
  done: { icon: CheckCircle2, label: "Criado", className: "text-emerald-600" },
  exists: { icon: CircleSlash, label: "Já existia", className: "text-zinc-500" },
  skipped: { icon: TriangleAlert, label: "Pulado", className: "text-amber-600" },
  failed: { icon: XCircle, label: "Falhou", className: "text-red-600" },
}

// One click to give a fresh environment what development needs: terms in
// force, coin prices and offers, and a Marca released with every Module.
export function BaseDataPanel() {
  const email = useAuthStore((s) => s.user?.email ?? "")
  const registry = useAdminRegistry()
  const { getToken } = useAdminAction()
  const [seed, setSeed] = useState<SeedInput>(() => defaultSeed(email))
  const [managerEmail, setManagerEmail] = useState("")
  const [steps, setSteps] = useState<SeedStep[]>([])
  const [running, setRunning] = useState(false)

  const brand = seed.brand
  // A second run skips the release of a Marca that exists.
  const releaseLeft = steps.some((s) => (s.key === "release" && s.status === "failed") || (s.key === "brand" && s.status === "exists"))
  const problems = [
    ...(seed.terms ? termsProblems(seed.terms).map((p) => `terms.${p}`) : []),
    ...(brand ? brandProblems(brand).map((p) => `brand.${p}`) : []),
  ]

  const patchBrand = (patch: Partial<NonNullable<SeedInput["brand"]>>) => setSeed((s) => (s.brand ? { ...s, brand: { ...s.brand, ...patch } } : s))
  const patchTerms = (patch: Partial<NonNullable<SeedInput["terms"]>>) => setSeed((s) => (s.terms ? { ...s, terms: { ...s.terms, ...patch } } : s))

  const start = async () => {
    setRunning(true)
    setSteps([])
    const input: SeedInput = {
      ...seed,
      members: managerEmail.trim() ? [{ email: managerEmail.trim().toLowerCase(), role: "manager" }] : [],
    }
    const ctx = { baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "", token: await getToken(), marcaId: null }
    const { created } = await runSeed(ctx, input, (step) => setSteps((list) => [...list, step]))
    if (created.terms) registry.addTerms(created.terms)
    created.coinPrices.forEach(registry.saveCoinPrice)
    created.offers.forEach(registry.saveOffer)
    if (created.brand && input.brand) {
      const b = created.brand
      registry.saveBrand({ id: b.id, name: b.name, address: b.address, ownerEmail: input.brand.ownerEmail, plan: b.plan, modules: b.modules, suspended: false, leadStatus: created.released ? "released" : "awaiting_release" })
      created.invitations.forEach((inv) => registry.addInvitation({ id: inv.id, brandId: b.id, email: inv.email, role: inv.role }))
    }
    setRunning(false)
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Section
        title="Dados de base"
        description="Cria o mínimo para desenvolver num ambiente novo. Rode de novo quando quiser: o que já existe aparece como “Já existia”. Rodar de novo não libera uma Marca que já existe: faça isso na aba Marcas."
      >
        <fieldset className="space-y-3">
          <ToggleRow
            label="Publicar termos de uso"
            checked={Boolean(seed.terms)}
            onChange={(on) => setSeed((s) => ({ ...s, terms: on ? defaultSeed(email).terms : null }))}
          />
          {seed.terms && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Versão" value={seed.terms.version} onChange={(e) => patchTerms({ version: e.target.value })} />
              <Field label="URL dos termos" value={seed.terms.termsUrl} invalid={problems.includes("terms.termsUrl")} onChange={(e) => patchTerms({ termsUrl: e.target.value })} />
              <Field label="URL da privacidade" value={seed.terms.privacyUrl} invalid={problems.includes("terms.privacyUrl")} onChange={(e) => patchTerms({ privacyUrl: e.target.value })} />
            </div>
          )}
          {seed.terms && <p className="text-xs text-amber-700">Versão publicada não muda. Os Creators passam a precisar aceitar esta versão.</p>}
        </fieldset>

        <fieldset className="space-y-2">
          <Label>Moedas</Label>
          <ul className="space-y-1 text-sm text-zinc-600">
            {seed.coinPrices.map((p) => (
              <li key={p.action}>
                Preço de <code>{p.action}</code>: {p.priceCoins} moedas
              </li>
            ))}
            {seed.plans.map((p) => (
              <li key={p.name}>
                Plano mensal {p.name}: {formatBrl(p.priceCents / 100, 2)} → {p.coins} moedas/mês
              </li>
            ))}
            {seed.packs.map((p) => (
              <li key={p.name}>
                Pacote {p.name}: {formatBrl(p.priceCents / 100, 2)} → {p.coins} moedas
              </li>
            ))}
          </ul>
          <p className="text-xs text-zinc-500">Edite ou desative depois na aba Planos e moedas. Rodar de novo cria outra oferta com o mesmo nome.</p>
        </fieldset>

        <fieldset className="space-y-3">
          <ToggleRow
            label="Criar Marca de desenvolvimento"
            checked={Boolean(brand)}
            onChange={(on) => setSeed((s) => ({ ...s, brand: on ? defaultSeed(email).brand : null }))}
          />
          {brand && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome" value={brand.name} onChange={(e) => patchBrand({ name: e.target.value, address: toBrandAddress(e.target.value) })} />
                <Field label="Endereço" value={brand.address} invalid={problems.includes("brand.address")} onChange={(e) => patchBrand({ address: e.target.value })} />
                <Field
                  label="E-mail do Dono"
                  hint="Padrão: o seu. Depois, recarregue a página e aceite o convite em /dashboard."
                  value={brand.ownerEmail}
                  invalid={problems.includes("brand.ownerEmail")}
                  onChange={(e) => patchBrand({ ownerEmail: e.target.value })}
                />
                <Field label="CNPJ" hint="14 dígitos." inputMode="numeric" value={brand.cnpj} invalid={problems.includes("brand.cnpj")} onChange={(e) => patchBrand({ cnpj: e.target.value })} />
                <Field label="Cor principal" value={brand.primaryColor} invalid={problems.includes("brand.primaryColor")} onChange={(e) => patchBrand({ primaryColor: e.target.value })} />
                <Field label="Plano (opcional)" hint="Chave de um Plano do identity." value={brand.plan ?? ""} onChange={(e) => patchBrand({ plan: e.target.value })} />
                <Field label="Convidar Gestor (opcional)" type="email" value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} />
                <Field
                  label="Moedas de cortesia"
                  type="number"
                  min={0}
                  value={seed.brandCoins}
                  onChange={(e) => setSeed((s) => ({ ...s, brandCoins: Math.max(0, Math.trunc(Number(e.target.value) || 0)) }))}
                />
              </div>
              <ToggleRow label="Liberar com todos os Módulos" checked={seed.enableAllModules} onChange={(on) => setSeed((s) => ({ ...s, enableAllModules: on }))} />
            </>
          )}
        </fieldset>

        <Button disabled={running || problems.length > 0} onClick={() => void start()}>
          {running && <Loader2 className="animate-spin" />}
          {running ? "Criando…" : "Criar dados de base"}
        </Button>
      </Section>

      <Section title="Resultado" description={steps.length ? undefined : "Cada passo aparece aqui."}>
        {releaseLeft && (
          <p className="text-sm text-amber-700">
            Se a Marca ainda aguarda liberação, libere-a na aba Marcas (se não estiver na lista, adicione pelo id). Rodar de novo não a libera.
          </p>
        )}
        <ul className="space-y-2">
          {steps.map((step) => {
            const status = STATUS[step.status]
            const Icon = status.icon
            return (
              <li key={step.key} className="flex items-start gap-2 text-sm">
                <Icon className={`mt-0.5 size-4 shrink-0 ${status.className}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{step.label}</span>
                  {step.code && <span className="block text-xs text-zinc-500">{step.code}</span>}
                </span>
                <Badge variant={step.status === "failed" ? "destructive" : "outline"}>{status.label}</Badge>
              </li>
            )
          })}
        </ul>
      </Section>
    </div>
  )
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <Label className="flex items-center gap-2 font-medium">
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      {label}
    </Label>
  )
}
