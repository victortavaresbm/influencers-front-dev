"use client"
import { useState } from "react"
import { Copy, Link2, LockOpen, Trash2 } from "lucide-react"
import { ActionsMenu } from "@/components/ui/actions-menu"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { Field, LEAD_STATUS_LABELS, Section, useAdminAction } from "@/components/admin/admin-ui"
import { ReleaseDialog } from "@/components/admin/release-dialog"
import { adminApi, brandProblems, configureAndRelease, isBrandAddress, isUnreleased, knownBrand, toBrandAddress, type CreateBrandInput } from "@/lib/api/admin"
import { isMarcaId } from "@/lib/api/client"
import { useAdminRegistry, type RegistryBrand } from "@/lib/stores/admin"

const EMPTY: CreateBrandInput = { name: "", address: "", primaryColor: "#111111", ownerEmail: "", cnpj: "" }

export function BrandsPanel() {
  const { run, busy } = useAdminAction()
  const brands = useAdminRegistry((s) => s.brands)
  const saveBrand = useAdminRegistry((s) => s.saveBrand)
  const forgetBrand = useAdminRegistry((s) => s.forgetBrand)
  const patchBrand = useAdminRegistry((s) => s.patchBrand)
  const [releasing, setReleasing] = useState<RegistryBrand | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [addressTouched, setAddressTouched] = useState(false)
  const [known, setKnown] = useState({ id: "", name: "", address: "" })
  const [moving, setMoving] = useState<RegistryBrand | null>(null)

  const problems = brandProblems(form)
  const show = (field: string) => form.name !== "" && problems.includes(field)

  const create = async () => {
    const brand = await run("create", (ctx) => adminApi.createBrand(ctx, form), "Marca criada, aguardando liberação. O Dono recebeu o convite.")
    if (!brand) return
    saveBrand({ id: brand.id, name: brand.name, address: brand.address, ownerEmail: form.ownerEmail, plan: brand.plan, modules: brand.modules, suspended: false, leadStatus: "awaiting_release" })
    setForm(EMPTY)
    setAddressTouched(false)
  }

  const addKnown = async () => {
    const record = await run("known", (ctx) => adminApi.getBrandRecord(ctx, known.id.trim()))
    if (!record) return
    // What the browser already knows about this Marca stays.
    const previous = brands.find((b) => b.id === record.id.toLowerCase())
    saveBrand({ ownerEmail: "", plan: "", modules: [], suspended: false, ...previous, ...knownBrand(record, known) })
    setKnown({ id: "", name: "", address: "" })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        <Section title="Criar Marca" description="Cria a Marca e convida o primeiro Dono pelo e-mail. Ela nasce sem Módulos e espera a liberação.">
          <Field
            label="Nome"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value, address: addressTouched ? form.address : toBrandAddress(e.target.value) })}
          />
          <Field
            label="Endereço"
            hint="app.plataforma.com/<endereço>. Fica reservado para sempre."
            value={form.address}
            invalid={show("address")}
            onChange={(e) => {
              setAddressTouched(true)
              setForm({ ...form, address: e.target.value })
            }}
          />
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Cor principal" value={form.primaryColor} invalid={show("primaryColor")} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} />
            <input
              type="color"
              aria-label="Escolher cor"
              className="mb-0.5 h-8 w-10 cursor-pointer rounded border border-zinc-200"
              value={/^#[0-9A-Fa-f]{6}$/.test(form.primaryColor) ? form.primaryColor : "#111111"}
              onChange={(e) => setForm({ ...form, primaryColor: e.target.value.toUpperCase() })}
            />
          </div>
          <Field label="E-mail do Dono" type="email" value={form.ownerEmail} invalid={show("ownerEmail")} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} />
          <Field label="CNPJ" hint="14 dígitos, com ou sem pontuação." inputMode="numeric" value={form.cnpj} invalid={show("cnpj")} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
          <Button disabled={problems.length > 0 || busy !== null} onClick={() => void create()}>
            {busy === "create" ? "Criando…" : "Criar Marca"}
          </Button>
        </Section>

        <Section title="Adicionar por id" description="Para agir numa Marca criada fora deste navegador.">
          <Field label="Id da Marca" placeholder="uuid" value={known.id} invalid={known.id !== "" && !isMarcaId(known.id.trim())} onChange={(e) => setKnown({ ...known, id: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Nome" value={known.name} onChange={(e) => setKnown({ ...known, name: e.target.value })} />
            <Field label="Endereço" value={known.address} onChange={(e) => setKnown({ ...known, address: e.target.value })} />
          </div>
          <Button variant="outline" disabled={!isMarcaId(known.id.trim()) || busy !== null} onClick={() => void addKnown()}>
            Adicionar ao registro
          </Button>
        </Section>
      </div>

      <Section title="Marcas" description="As que você criou, adicionou ou escolheu neste navegador. Para achar qualquer Marca, use a busca nas abas Permissões e Moedas.">
        {brands.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma Marca no registro.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Marca</TableHead>
                <TableHead>Dono convidado</TableHead>
                <TableHead>Plano</TableHead>
                <TableHead>Módulos</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {brands.map((brand) => (
                <TableRow key={brand.id}>
                  <TableCell>
                    <span className="block font-medium">{brand.name}</span>
                    <span className="block text-xs text-zinc-500">{brand.address}</span>
                    {brand.suspended && <Badge variant="destructive">Suspensa</Badge>}
                    {isUnreleased(brand.leadStatus) && brand.leadStatus && <Badge variant="outline">{LEAD_STATUS_LABELS[brand.leadStatus]}</Badge>}
                  </TableCell>
                  <TableCell>{brand.ownerEmail || "—"}</TableCell>
                  <TableCell>{brand.plan || "—"}</TableCell>
                  <TableCell className="max-w-48 whitespace-normal text-xs">{brand.modules.join(", ") || "—"}</TableCell>
                  <TableCell>
                    <ActionsMenu
                      trigger="ellipsis"
                      items={[
                        ...(isUnreleased(brand.leadStatus) ? [{ label: "Liberar", icon: LockOpen, onSelect: () => setReleasing(brand) }] : []),
                        {
                          label: "Copiar id",
                          icon: Copy,
                          onSelect: () => {
                            void navigator.clipboard.writeText(brand.id)
                            toast.add({ type: "success", title: "Id copiado" })
                          },
                        },
                        { label: "Trocar endereço", icon: Link2, onSelect: () => setMoving(brand) },
                        { label: "Remover do registro", icon: Trash2, destructive: true, onSelect: () => forgetBrand(brand.id) },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>

      {releasing && (
        <ReleaseDialog
          brandId={releasing.id}
          name={releasing.name}
          release={(ctx, billing, options) => configureAndRelease(ctx, releasing.id, billing, options)}
          onClose={() => setReleasing(null)}
          onReleased={(result) => {
            patchBrand(releasing.id, { plan: result.plan, modules: result.modules })
            setReleasing(null)
          }}
        />
      )}

      <AddressDialog key={moving?.id ?? "none"} brand={moving} onClose={() => setMoving(null)} />
    </div>
  )
}

function AddressDialog({ brand, onClose }: { brand: RegistryBrand | null; onClose: () => void }) {
  const { run, busy } = useAdminAction()
  const patchBrand = useAdminRegistry((s) => s.patchBrand)
  const [address, setAddress] = useState("")

  const save = async () => {
    if (!brand) return
    const moved = await run("address", (ctx) => adminApi.changeAddress(ctx, brand.id, address.trim()), "Endereço trocado. O antigo continua levando à Marca.")
    if (!moved) return
    patchBrand(brand.id, { address: moved.address })
    onClose()
  }

  return (
    <Dialog
      open={brand !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trocar endereço de {brand?.name}</DialogTitle>
        </DialogHeader>
        <Field label="Novo endereço" value={address} invalid={address !== "" && !isBrandAddress(address.trim())} onChange={(e) => setAddress(e.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!isBrandAddress(address.trim()) || busy !== null} onClick={() => void save()}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
