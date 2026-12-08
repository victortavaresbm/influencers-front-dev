"use client"
import { useState } from "react"
import { Ban, Pencil } from "lucide-react"
import { ActionsMenu } from "@/components/ui/actions-menu"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BrandSelect, Field, Section, useAdminAction } from "@/components/admin/admin-ui"
import { adminApi, isCoinAction, offerProblems, reaisToCents, type CoinOfferKind } from "@/lib/api/admin"
import { formatBrl } from "@/lib/format"
import { useAdminRegistry, type RegistryOffer } from "@/lib/stores/admin"

const KIND_LABEL: Record<CoinOfferKind, string> = { plan: "Plano mensal", pack: "Pacote avulso" }

// Coin offers the Marcas buy (finance), the price of each paid action, and
// coins given or taken by hand.
export function CoinsPanel() {
  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        <OfferForm />
        <PriceForm />
        <AdjustForm />
      </div>
      <OffersTable />
    </div>
  )
}

const EMPTY_OFFER = { name: "", price: "", coins: "" }

function OfferForm({ editing, onDone }: { editing?: RegistryOffer; onDone?: () => void }) {
  const { run, busy } = useAdminAction()
  const saveOffer = useAdminRegistry((s) => s.saveOffer)
  const [kind, setKind] = useState<CoinOfferKind>(editing?.kind ?? "plan")
  const [form, setForm] = useState(
    editing ? { name: editing.name, price: (editing.priceCents / 100).toFixed(2).replace(".", ","), coins: String(editing.coins) } : EMPTY_OFFER
  )
  const input = { name: form.name.trim(), priceCents: reaisToCents(form.price), coins: Number(form.coins) }
  const problems = offerProblems(input)

  const save = async () => {
    const offer = await run(
      "offer",
      (ctx) => (editing ? adminApi.editOffer(ctx, kind, editing.offerId, input) : adminApi.createOffer(ctx, kind, input)),
      editing ? "Nova versão salva. Assinaturas ativas mantêm o preço até renovar." : `${KIND_LABEL[kind]} criado.`
    )
    if (!offer) return
    saveOffer({ ...offer, kind })
    setForm(EMPTY_OFFER)
    onDone?.()
  }

  return (
    <Section
      title={editing ? `Editar ${editing.name}` : "Criar plano ou pacote de moedas"}
      description={editing ? "Editar cria uma nova versão da oferta." : "Plano: cobra e credita por mês. Pacote: compra avulsa."}
    >
      {!editing && (
        <div className="space-y-1.5">
          <Label>Tipo</Label>
          <Select value={kind} onValueChange={(value) => (value === "plan" || value === "pack") && setKind(value)}>
            <SelectTrigger className="w-full">
              <SelectValue>{(value) => KIND_LABEL[value as CoinOfferKind]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="plan">{KIND_LABEL.plan}</SelectItem>
              <SelectItem value="pack">{KIND_LABEL.pack}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      <Field label="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={kind === "plan" ? "Preço por mês (R$)" : "Preço (R$)"} inputMode="decimal" placeholder="99,90" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <Field label={kind === "plan" ? "Moedas por mês" : "Moedas"} type="number" min={1} value={form.coins} onChange={(e) => setForm({ ...form, coins: e.target.value })} />
      </div>
      <div className="flex gap-2">
        {editing && (
          <Button variant="outline" onClick={onDone}>
            Cancelar
          </Button>
        )}
        <Button disabled={problems.length > 0 || busy !== null} onClick={() => void save()}>
          {editing ? "Salvar" : "Criar"}
        </Button>
      </div>
    </Section>
  )
}

function OffersTable() {
  const { run } = useAdminAction()
  const offers = useAdminRegistry((s) => s.offers)
  const saveOffer = useAdminRegistry((s) => s.saveOffer)
  const prices = useAdminRegistry((s) => s.coinPrices)
  const [editing, setEditing] = useState<RegistryOffer | null>(null)

  const deactivate = async (offer: RegistryOffer) => {
    const result = await run("deactivate", (ctx) => adminApi.deactivateOffer(ctx, offer.kind, offer.offerId), `${offer.name} saiu da loja.`)
    if (result) saveOffer({ ...result, kind: offer.kind })
  }

  return (
    <div className="space-y-4">
      {editing && <OfferForm key={editing.offerId} editing={editing} onDone={() => setEditing(null)} />}
      <Section title="Ofertas" description="Criadas neste navegador. Desativar tira da loja; nada é apagado.">
        {offers.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma oferta no registro.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Oferta</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="text-right">Moedas</TableHead>
                <TableHead>Versão</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.map((offer) => (
                <TableRow key={offer.offerId}>
                  <TableCell>
                    {offer.name} {!offer.active && <Badge variant="outline">Inativa</Badge>}
                  </TableCell>
                  <TableCell>{KIND_LABEL[offer.kind]}</TableCell>
                  <TableCell className="text-right">{formatBrl(offer.priceCents / 100, 2)}</TableCell>
                  <TableCell className="text-right">{offer.coins}</TableCell>
                  <TableCell>v{offer.version}</TableCell>
                  <TableCell>
                    <ActionsMenu
                      trigger="ellipsis"
                      items={[
                        { label: "Editar", icon: Pencil, onSelect: () => setEditing(offer) },
                        { label: "Desativar", icon: Ban, destructive: true, disabled: !offer.active, onSelect: () => void deactivate(offer) },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>
      {prices.length > 0 && (
        <Section title="Preços por ação">
          <ul className="space-y-1 text-sm">
            {prices.map((price) => (
              <li key={price.action}>
                <code>{price.action}</code>: {price.priceCoins} moedas
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

function PriceForm() {
  const { run, busy } = useAdminAction()
  const saveCoinPrice = useAdminRegistry((s) => s.saveCoinPrice)
  const [action, setAction] = useState("creator_profile_open")
  const [price, setPrice] = useState("8")
  const priceCoins = Number(price)
  const valid = isCoinAction(action) && Number.isInteger(priceCoins) && priceCoins >= 1

  const save = async () => {
    const stored = await run("price", (ctx) => adminApi.setCoinPrice(ctx, { action, priceCoins }), "Preço salvo. Vale para as próximas cobranças.")
    if (stored) saveCoinPrice(stored)
  }

  return (
    <Section title="Preço de ação paga" description="Cria a ação se for nova. Cobranças já feitas mantêm o preço antigo.">
      <div className="grid grid-cols-[1fr_100px] gap-2">
        <Field label="Ação" hint="snake_case" value={action} invalid={action !== "" && !isCoinAction(action)} onChange={(e) => setAction(e.target.value)} />
        <Field label="Moedas" type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} />
      </div>
      <Button disabled={!valid || busy !== null} onClick={() => void save()}>
        Salvar preço
      </Button>
    </Section>
  )
}

function defaultExpiry() {
  const date = new Date()
  date.setFullYear(date.getFullYear() + 1)
  return date.toISOString().slice(0, 10)
}

function AdjustForm() {
  const { run, busy } = useAdminAction()
  const brands = useAdminRegistry((s) => s.brands)
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "")
  const [amount, setAmount] = useState("100")
  const [reason, setReason] = useState("")
  const [expires, setExpires] = useState(defaultExpiry)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))

  const amountCoins = Number(amount)
  const credit = amountCoins > 0
  const expiresAt = credit ? new Date(`${expires}T23:59:59Z`) : null
  const valid =
    Boolean(brandId) &&
    Number.isInteger(amountCoins) &&
    amountCoins !== 0 &&
    reason.trim().length > 0 &&
    reason.length <= 500 &&
    (!credit || expires > today)

  const adjust = async () => {
    const entry = await run("adjust", (ctx) =>
      adminApi.adjustCoins(ctx, brandId, { amountCoins, reason: reason.trim(), ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}) })
    )
    if (!entry) return
    toast.add({ type: "success", title: `Saldo da Marca: ${entry.balanceCoins} moedas.` })
    setReason("")
  }

  return (
    <Section title="Ajustar moedas da Marca" description="Positivo credita (com validade); negativo debita sem passar de zero.">
      <BrandSelect value={brandId} onChange={setBrandId} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Moedas" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
        {credit && <Field label="Válidas até" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />}
      </div>
      <Field label="Motivo" placeholder="Cortesia, teste, estorno…" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button disabled={!valid || busy !== null} onClick={() => void adjust()}>
        {credit ? "Creditar" : "Debitar"}
      </Button>
    </Section>
  )
}
