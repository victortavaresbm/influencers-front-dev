"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Store, Sparkles, Users, Check } from "lucide-react"
import { SiInstagram, SiTiktok, SiYoutube } from "react-icons/si"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { isRealUser } from "@/components/auth/clerk-bridge"
import { useAuthStore } from "@/lib/stores/auth"
import { useMarcaStore } from "@/lib/api/marca"
import {
  SOCIAL_NETWORKS,
  isOnboarded,
  useOnboardingStore,
  type AccountType,
  type OnboardingAddress,
  type SocialNetwork,
} from "@/lib/stores/onboarding"

const NETWORK_META: Record<SocialNetwork, { label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }> = {
  instagram: { label: "Instagram", Icon: SiInstagram },
  tiktok: { label: "TikTok", Icon: SiTiktok },
  youtube: { label: "YouTube", Icon: SiYoutube },
}

const TYPES: { id: AccountType; label: string; help: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: "creator", label: "Creator", help: "Divulgo marcas e vendo com meus links e cupons.", Icon: Sparkles },
  { id: "brand", label: "Marca", help: "Gerencio meus creators, campanhas e vendas.", Icon: Store },
  { id: "consultancy", label: "Consultoria", help: "Represento e opero por creators que me autorizam.", Icon: Users },
]

function formatPhone(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

function formatCpf(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11)
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2")
}

function formatCnpj(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 14)
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2")
}

function formatCep(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 8)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

const emptyAddress: OnboardingAddress = { cep: "", street: "", number: "", district: "", city: "", state: "" }

export default function OnboardingPage() {
  const router = useRouter()
  const realUser = useAuthStore((s) => (isRealUser(s.user) ? s.user : null))
  const records = useOnboardingStore((s) => s.records)
  const complete = useOnboardingStore((s) => s.complete)
  const marcaStatus = useMarcaStore((s) => s.status)
  const hasMembership = useMarcaStore((s) => s.brands.length > 0 || s.invitations.length > 0)

  const [step, setStep] = useState(0)
  const [accountType, setAccountType] = useState<AccountType | null>(null)
  const [fullName, setFullName] = useState("")
  const [phone, setPhone] = useState("")
  const [cpf, setCpf] = useState("") // kept local only; never persisted (finance's domain)
  const [address, setAddress] = useState<OnboardingAddress>(emptyAddress)
  const [handles, setHandles] = useState<Partial<Record<SocialNetwork, string>>>({})
  const [optIns, setOptIns] = useState<SocialNetwork[]>([])
  // Brand fields.
  const [brandName, setBrandName] = useState("")
  const [website, setWebsite] = useState("")
  const [segment, setSegment] = useState("")
  const [cnpj, setCnpj] = useState("") // kept local only; never persisted (sensitive)

  // Guard: only a signed-in real account onboards; a done account or a Member
  // goes straight to its area.
  useEffect(() => {
    if (!realUser) {
      router.replace("/login")
      return
    }
    if (isOnboarded(records, realUser.id)) {
      const rec = records[realUser.id]
      const dest = rec.accountType === "brand" ? (hasMembership ? "/dashboard" : "/discovery") : "/creator/dashboard"
      router.replace(dest)
      return
    }
    if (marcaStatus === "ready" && hasMembership) router.replace("/dashboard")
  }, [realUser, records, hasMembership, marcaStatus, router])

  useEffect(() => {
    if (realUser && !fullName) setFullName(realUser.name === "Conta" ? "" : realUser.name ?? "")
  }, [realUser, fullName])

  const declaredNetworks = useMemo(
    () => SOCIAL_NETWORKS.filter((n) => (handles[n] ?? "").trim().length > 0),
    [handles]
  )

  if (!realUser) return null

  const totalSteps = accountType === "brand" ? 3 : 4
  const progress = Math.round(((step + 1) / totalSteps) * 100)

  const setHandle = (network: SocialNetwork, value: string) =>
    setHandles((prev) => ({ ...prev, [network]: value.replace(/^@+/, "") }))

  const toggleOptIn = (network: SocialNetwork) =>
    setOptIns((prev) => (prev.includes(network) ? prev.filter((n) => n !== network) : [...prev, network]))

  const finishCreator = () => {
    complete(realUser.id, {
      accountType: "creator",
      fullName: fullName.trim(),
      phone: phone.replace(/\D/g, ""),
      address,
      handles: Object.fromEntries(declaredNetworks.map((n) => [n, (handles[n] ?? "").trim()])),
      optIns,
      completedAt: new Date().toISOString(),
    })
    useAuthStore.setState({ user: { ...realUser, role: "creator", name: fullName.trim() || realUser.name } })
    router.replace("/creator/dashboard")
  }

  const finishBrand = () => {
    complete(realUser.id, {
      accountType: "brand",
      fullName: fullName.trim(),
      phone: phone.replace(/\D/g, ""),
      address: emptyAddress,
      handles: {},
      optIns: [],
      brand: { name: brandName.trim(), website: website.trim(), segment: segment.trim() },
      completedAt: new Date().toISOString(),
    })
    useAuthStore.setState({ user: { ...realUser, role: "brand", organizationName: brandName.trim() } })
    // Avulsa brand lands on Creator Search — its only enabled feature.
    router.replace("/discovery")
  }

  const canNextPersonal = fullName.trim().length > 1 && phone.replace(/\D/g, "").length >= 10
  const canNextBrand = brandName.trim().length > 1

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-xl p-8">
        <div className="mb-6">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="font-medium uppercase tracking-wide">Criar conta</span>
            <span>
              Passo {step + 1} de {totalSteps}
            </span>
          </div>
          <Progress value={progress} className="mt-2" />
        </div>

        {/* Step 0 — account type */}
        {step === 0 && (
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Que tipo de conta é essa?</h1>
            <p className="mt-1 text-sm text-zinc-500">Isso define sua experiência na plataforma.</p>
            <div className="mt-5 grid gap-3">
              {TYPES.map(({ id, label, help, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAccountType(id)}
                  className={cn(
                    "flex items-start gap-3 rounded-lg border p-4 text-left transition-colors",
                    accountType === id ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 hover:bg-zinc-50"
                  )}
                >
                  <Icon size={20} className="mt-0.5 shrink-0 text-zinc-700" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-zinc-900">{label}</span>
                    <span className="block text-xs text-zinc-500">{help}</span>
                  </span>
                  {accountType === id && <Check size={18} className="mt-0.5 shrink-0 text-zinc-900" />}
                </button>
              ))}
            </div>

            {accountType === "consultancy" && (
              <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                A entrada de consultoria chega em breve. Por enquanto, escolha Creator ou Marca.
              </p>
            )}

            <div className="mt-6 flex justify-end">
              <Button disabled={accountType !== "creator" && accountType !== "brand"} onClick={() => setStep(1)}>
                Continuar
              </Button>
            </div>
          </div>
        )}

        {/* ─────────── Creator path ─────────── */}
        {accountType === "creator" && step === 1 && (
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Seus dados</h1>
            <p className="mt-1 text-sm text-zinc-500">Usamos para seu perfil e para os pagamentos de comissão.</p>
            <div className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fullName">Nome completo</Label>
                <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Seu nome completo" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Telefone</Label>
                  <Input id="phone" inputMode="tel" value={formatPhone(phone)} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 90000-0000" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cpf">CPF</Label>
                  <Input id="cpf" inputMode="numeric" value={formatCpf(cpf)} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" />
                  <p className="text-[11px] text-zinc-400">Usado só para pagamentos. Guardado com segurança.</p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
                <div className="space-y-1.5">
                  <Label htmlFor="cep">CEP</Label>
                  <Input id="cep" inputMode="numeric" value={formatCep(address.cep)} onChange={(e) => setAddress({ ...address, cep: e.target.value })} placeholder="00000-000" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="uf">UF</Label>
                  <Input id="uf" maxLength={2} value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value.toUpperCase() })} placeholder="SP" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
                <div className="space-y-1.5">
                  <Label htmlFor="street">Rua</Label>
                  <Input id="street" value={address.street} onChange={(e) => setAddress({ ...address, street: e.target.value })} placeholder="Avenida..." />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="number">Número</Label>
                  <Input id="number" value={address.number} onChange={(e) => setAddress({ ...address, number: e.target.value })} placeholder="123" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="district">Bairro</Label>
                  <Input id="district" value={address.district} onChange={(e) => setAddress({ ...address, district: e.target.value })} placeholder="Centro" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="city">Cidade</Label>
                  <Input id="city" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} placeholder="São Paulo" />
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-between">
              <Button variant="ghost" onClick={() => setStep(0)}>Voltar</Button>
              <Button disabled={!canNextPersonal} onClick={() => setStep(2)}>Continuar</Button>
            </div>
          </div>
        )}

        {accountType === "creator" && step === 2 && (
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Suas redes sociais</h1>
            <p className="mt-1 text-sm text-zinc-500">Informe o @ das redes que você usa. Pode deixar em branco as que não tiver.</p>
            <div className="mt-5 space-y-3">
              {SOCIAL_NETWORKS.map((network) => {
                const { label, Icon } = NETWORK_META[network]
                return (
                  <div key={network} className="space-y-1.5">
                    <Label htmlFor={network} className="flex items-center gap-2">
                      <Icon size={14} className="text-zinc-500" /> {label}
                    </Label>
                    <div className="flex items-center rounded-md border border-zinc-200 focus-within:border-zinc-400">
                      <span className="pl-3 text-sm text-zinc-400">@</span>
                      <Input id={network} value={handles[network] ?? ""} onChange={(e) => setHandle(network, e.target.value)} placeholder="seu_usuario" className="border-0 focus-visible:ring-0" />
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="mt-6 flex justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}>Voltar</Button>
              <Button onClick={() => setStep(3)}>Continuar</Button>
            </div>
          </div>
        )}

        {accountType === "creator" && step === 3 && (
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Conecte suas redes</h1>
            <p className="mt-1 text-sm text-zinc-500">
              O opt-in autoriza a WeSell a medir seu conteúdo e vendas. Você pode conectar agora ou depois, no seu perfil.
            </p>
            <div className="mt-5 space-y-3">
              {SOCIAL_NETWORKS.map((network) => {
                const { label, Icon } = NETWORK_META[network]
                const handle = handles[network]?.trim()
                const connected = optIns.includes(network)
                return (
                  <div key={network} className="flex items-center gap-3 rounded-lg border border-zinc-200 p-3">
                    <Icon size={18} className="text-zinc-600" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-zinc-900">{label}</span>
                      <span className="block text-xs text-zinc-400">{handle ? `@${handle}` : "Sem @ informado"}</span>
                    </span>
                    <Button size="sm" variant={connected ? "outline" : "default"} onClick={() => toggleOptIn(network)} disabled={!handle}>
                      {connected ? (<><Check size={14} /> Conectado</>) : "Conectar"}
                    </Button>
                  </div>
                )
              })}
            </div>
            <p className="mt-3 text-[11px] text-zinc-400">
              Pelo menos uma rede conectada é exigida para se candidatar a campanhas; navegar no marketplace é livre.
            </p>
            <div className="mt-6 flex justify-between">
              <Button variant="ghost" onClick={() => setStep(2)}>Voltar</Button>
              <Button onClick={finishCreator}>Concluir</Button>
            </div>
          </div>
        )}

        {/* ─────────── Brand path ─────────── */}
        {accountType === "brand" && step === 1 && (
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Sobre a sua marca</h1>
            <p className="mt-1 text-sm text-zinc-500">Como ela aparece para os creators na plataforma.</p>
            <div className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="brandName">Nome da marca</Label>
                <Input id="brandName" value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Ex.: Natura" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="website">Site</Label>
                <Input id="website" inputMode="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://suamarca.com.br" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="segment">Segmento</Label>
                <Input id="segment" value={segment} onChange={(e) => setSegment(e.target.value)} placeholder="Ex.: Beleza, Moda, Alimentação" />
              </div>
            </div>
            <div className="mt-6 flex justify-between">
              <Button variant="ghost" onClick={() => setStep(0)}>Voltar</Button>
              <Button disabled={!canNextBrand} onClick={() => setStep(2)}>Continuar</Button>
            </div>
          </div>
        )}

        {accountType === "brand" && step === 2 && (
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Responsável pela conta</h1>
            <p className="mt-1 text-sm text-zinc-500">Quem administra a marca na plataforma.</p>
            <div className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="respName">Nome completo</Label>
                <Input id="respName" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Seu nome completo" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="respPhone">Telefone</Label>
                  <Input id="respPhone" inputMode="tel" value={formatPhone(phone)} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 90000-0000" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cnpj">CNPJ</Label>
                  <Input id="cnpj" inputMode="numeric" value={formatCnpj(cnpj)} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" />
                  <p className="text-[11px] text-zinc-400">Usado para notas e repasses. Guardado com segurança.</p>
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}>Voltar</Button>
              <Button disabled={!canNextPersonal} onClick={finishBrand}>Concluir</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
