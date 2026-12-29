"use client"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BrandSelect, Field, Section, useAdminAction } from "@/components/admin/admin-ui"
import { SubscriptionSection } from "@/components/admin/subscription-section"
import {
  MODULE_KEYS,
  SUSPENSION_REASONS,
  adminApi,
  isEmail,
  isUnreleased,
  type BrandModules,
  type MemberRole,
  type ModuleKey,
  type PlanPreview,
  type SuspensionReason,
} from "@/lib/api/admin"
import { useAdminRegistry } from "@/lib/stores/admin"

export const MODULE_LABEL: Record<ModuleKey, string> = {
  finance: "Comissões e financeiro",
  gamification: "Gamificação",
  materials: "Materiais",
  sales: "Vendas",
  social_listening: "Captura de conteúdo",
}

const REASON_LABEL: Record<SuspensionReason, string> = { fraud: "Fraude", contract: "Contrato", other: "Outro" }
const ROLE_LABEL: Record<MemberRole, string> = { owner: "Dono", manager: "Gestor" }

function enabledModules(result: BrandModules) {
  return result.modules.filter((m) => m.enabled).map((m) => m.key)
}

// What a Marca may do: its Plan and Modules, who acts in it and in which
// role, whether it is suspended, its discovery ceiling and its Assinatura.
export function PermissionsPanel() {
  const brands = useAdminRegistry((s) => s.brands)
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "")
  const brand = brands.find((b) => b.id === brandId)

  return (
    <div className="space-y-4">
      <div className="max-w-md">
        <BrandSelect value={brandId} onChange={setBrandId} />
      </div>
      {brand ? (
        // Remount per Marca so no form carries over.
        <div key={brand.id} className="grid gap-4 lg:grid-cols-2">
          <ModulesSection brandId={brand.id} modules={brand.modules} plan={brand.plan} locked={isUnreleased(brand.leadStatus)} />
          <PlanSection brandId={brand.id} locked={isUnreleased(brand.leadStatus)} />
          <MembersSection brandId={brand.id} />
          <SuspensionSection brandId={brand.id} suspended={brand.suspended} />
          <DiscoverySection brandId={brand.id} />
          <SubscriptionSection brandId={brand.id} />
        </div>
      ) : (
        <p className="text-sm text-zinc-500">Busque e escolha uma Marca.</p>
      )}
    </div>
  )
}

// The gateway refuses Plan and Modules until the release.
const LOCKED_HINT = "Aguardando liberação: Plano e Módulos entram quando a Marca for liberada, na aba Marcas."

function ModulesSection({ brandId, modules, plan, locked }: { brandId: string; modules: ModuleKey[]; plan: string; locked: boolean }) {
  const { run, busy } = useAdminAction()
  const patchBrand = useAdminRegistry((s) => s.patchBrand)
  const [sources, setSources] = useState<Partial<Record<ModuleKey, "plan" | "manual">>>({})

  const toggle = async (module: ModuleKey, enabled: boolean) => {
    const result = await run(module, (ctx) => adminApi.setModule(ctx, brandId, module, enabled))
    if (!result) return
    patchBrand(brandId, { modules: enabledModules(result), plan: result.plan })
    setSources(Object.fromEntries(result.modules.map((m) => [m.key, m.source])))
  }

  return (
    <Section title="Módulos" description={locked ? LOCKED_HINT : `Plano atual: ${plan || "nenhum"}. Ligar ou desligar à mão vira ajuste manual, que a troca de Plano descarta.`}>
      <ul className="space-y-2">
        {MODULE_KEYS.map((module) => (
          <li key={module} className="flex items-center gap-2">
            <Label className="flex flex-1 items-center gap-2">
              <Checkbox checked={modules.includes(module)} disabled={locked || busy !== null} onCheckedChange={(value) => void toggle(module, value === true)} />
              {MODULE_LABEL[module]}
              <code className="text-xs text-zinc-400">{module}</code>
            </Label>
            {sources[module] && <Badge variant="outline">{sources[module] === "plan" ? "do Plano" : "manual"}</Badge>}
          </li>
        ))}
      </ul>
      <p className="text-xs text-zinc-500">O estado vem do registro deste navegador e se atualiza a cada mudança.</p>
    </Section>
  )
}

function PlanSection({ brandId, locked }: { brandId: string; locked: boolean }) {
  const { run, busy } = useAdminAction()
  const patchBrand = useAdminRegistry((s) => s.patchBrand)
  const [plan, setPlan] = useState("")
  const [preview, setPreview] = useState<PlanPreview | null>(null)
  const [confirm, setConfirm] = useState(false)

  const key = plan.trim()
  const needsConfirm = Boolean(preview?.manualOverridesLost.length)

  const change = async () => {
    const result = await run("plan", (ctx) => adminApi.changePlan(ctx, brandId, key, confirm), `Plano trocado para ${key}.`)
    if (!result) return
    patchBrand(brandId, { plan: result.plan, modules: enabledModules(result) })
    setPreview(null)
    setConfirm(false)
  }

  return (
    <Section title="Plano" description={locked ? LOCKED_HINT : "Os Planos vivem no identity (migração). Informe a chave e veja o efeito antes de trocar."}>
      <Field
        label="Chave do Plano"
        disabled={locked}
        value={plan}
        onChange={(e) => {
          setPlan(e.target.value)
          setPreview(null)
          setConfirm(false)
        }}
      />
      {preview && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-zinc-500">Liga</dt>
          <dd>{preview.turnOn.join(", ") || "—"}</dd>
          <dt className="text-zinc-500">Desliga</dt>
          <dd>{preview.turnOff.join(", ") || "—"}</dd>
          <dt className="text-zinc-500">Ajustes perdidos</dt>
          <dd>{preview.manualOverridesLost.join(", ") || "—"}</dd>
        </dl>
      )}
      {needsConfirm && (
        <Label className="flex items-center gap-2">
          <Checkbox checked={confirm} onCheckedChange={(value) => setConfirm(value === true)} />
          Descartar os ajustes manuais
        </Label>
      )}
      <div className="flex gap-2">
        <Button variant="outline" disabled={locked || !key || busy !== null} onClick={() => void run("preview", (ctx) => adminApi.previewPlan(ctx, brandId, key)).then((p) => p && setPreview(p))}>
          Prever
        </Button>
        <Button disabled={locked || !preview || (needsConfirm && !confirm) || busy !== null} onClick={() => void change()}>
          Trocar Plano
        </Button>
      </div>
    </Section>
  )
}

function MembersSection({ brandId }: { brandId: string }) {
  const { run, busy } = useAdminAction()
  const addInvitation = useAdminRegistry((s) => s.addInvitation)
  const allInvitations = useAdminRegistry((s) => s.invitations)
  const invitations = allInvitations.filter((i) => i.brandId === brandId)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<MemberRole>("manager")

  const invite = async () => {
    const target = email.trim().toLowerCase()
    const invitation = await run("invite", (ctx) => adminApi.inviteMember(ctx, brandId, { email: target, role }), `Convite enviado para ${target}.`)
    if (!invitation) return
    addInvitation({ id: invitation.id, brandId, email: target, role })
    setEmail("")
  }

  return (
    <Section title="Membros" description="Convida um e-mail como Dono (tudo, inclusive convidar) ou Gestor. O convite aparece quando a pessoa entra.">
      <div className="grid grid-cols-[1fr_140px] items-end gap-2">
        <Field label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="space-y-1.5">
          <Label>Papel</Label>
          <Select value={role} onValueChange={(value) => (value === "owner" || value === "manager") && setRole(value)}>
            <SelectTrigger className="w-full">
              <SelectValue>{(value) => ROLE_LABEL[value as MemberRole]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="manager">Gestor</SelectItem>
              <SelectItem value="owner">Dono</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <Button disabled={!isEmail(email.trim()) || busy !== null} onClick={() => void invite()}>
        Convidar
      </Button>
      {invitations.length > 0 && (
        <ul className="space-y-1 text-sm">
          {invitations.map((inv) => (
            <li key={inv.id} className="flex justify-between gap-2">
              <span className="truncate">{inv.email}</span>
              <Badge variant="outline">{ROLE_LABEL[inv.role]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function SuspensionSection({ brandId, suspended }: { brandId: string; suspended: boolean }) {
  const { run, busy } = useAdminAction()
  const patchBrand = useAdminRegistry((s) => s.patchBrand)
  const [reason, setReason] = useState<SuspensionReason>("other")
  const [locks, setLocks] = useState<string[] | null>(null)

  const apply = async (suspend: boolean) => {
    const result = await run("suspension", (ctx) => (suspend ? adminApi.suspend(ctx, brandId, reason) : adminApi.liftSuspension(ctx, brandId)))
    if (!result) return
    patchBrand(brandId, { suspended: result.suspended })
    setLocks(result.activeLocks)
  }

  return (
    <Section title="Suspensão" description="Suspensa, a Marca só acessa a Assinatura e a leitura do Branding.">
      <p className="text-sm">
        Estado: {suspended ? <Badge variant="destructive">Suspensa</Badge> : <Badge variant="outline">Ativa</Badge>}
        {locks && locks.length > 0 && <span className="ml-2 text-xs text-zinc-500">Travas: {locks.join(", ")}</span>}
      </p>
      <div className="flex items-end gap-2">
        <div className="w-40 space-y-1.5">
          <Label>Motivo</Label>
          <Select value={reason} onValueChange={(value) => SUSPENSION_REASONS.includes(value as SuspensionReason) && setReason(value as SuspensionReason)}>
            <SelectTrigger className="w-full">
              <SelectValue>{(value) => REASON_LABEL[value as SuspensionReason]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {SUSPENSION_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {REASON_LABEL[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="destructive" disabled={busy !== null} onClick={() => void apply(true)}>
          Suspender
        </Button>
        <Button variant="outline" disabled={busy !== null} onClick={() => void apply(false)}>
          Retirar suspensão
        </Button>
      </div>
      <p className="text-xs text-zinc-500">Retirar só tira a trava manual: a trava financeira continua até o pagamento.</p>
    </Section>
  )
}

function DiscoverySection({ brandId }: { brandId: string }) {
  const { run, busy } = useAdminAction()
  const [limit, setLimit] = useState("200")
  const value = Number(limit)
  const valid = Number.isInteger(value) && value >= 1

  return (
    <Section title="Teto de descoberta" description="Chamadas reais à Meta por hora (janela móvel). Padrão: 200.">
      <Field label="Chamadas por hora" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
      <Button disabled={!valid || busy !== null} onClick={() => void run("discovery", (ctx) => adminApi.setDiscoveryLimit(ctx, brandId, value), "Teto atualizado.")}>
        Salvar teto
      </Button>
    </Section>
  )
}
