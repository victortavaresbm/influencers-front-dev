"use client"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BrandSelect, Field, Section, useAdminAction, useAdminError } from "@/components/admin/admin-ui"
import { meContext } from "@/lib/api/client"
import { parsePoints, scoringAdminApi, type AdminFactType } from "@/lib/api/scoring-admin"
import { useAdminRegistry } from "@/lib/stores/admin"

function pointsText(points: number | null) {
  return points == null ? "" : String(points)
}

function pointsLabel(points: number | null) {
  return points == null ? "—" : String(points)
}

// The global catalog of Tipos de fato: the Regra da Plataforma (only on the
// ones that score on the Platform), the Regra sugerida to the Marcas, and the
// Integrações exclusivas. The Regra da Plataforma exists only on this screen.
export function ScoringPanel() {
  const { getToken } = useAdminAction()
  const errorMessage = useAdminError()
  const [factTypes, setFactTypes] = useState<AdminFactType[] | null>(null)
  const [editing, setEditing] = useState<AdminFactType | null>(null)
  // Bumped by "Recarregar" to read the catalog again.
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let current = true
    void (async () => {
      try {
        const list = await scoringAdminApi.listFactTypes(await meContext(getToken))
        if (current) setFactTypes(list)
      } catch (err) {
        if (current) toast.add({ type: "error", title: errorMessage(err) })
      }
    })()
    return () => {
      current = false
    }
  }, [getToken, errorMessage, reload])

  const replace = (saved: AdminFactType) => {
    setFactTypes((current) => {
      const list = current ?? []
      return list.some((f) => f.key === saved.key) ? list.map((f) => (f.key === saved.key ? saved : f)) : [...list, saved]
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        {editing && (
          <RulesForm
            key={editing.key}
            factType={editing}
            onDone={(saved) => {
              if (saved) replace(saved)
              setEditing(null)
            }}
          />
        )}
        <ExclusiveIntegrationForm onCreated={replace} />
      </div>
      <CatalogTable factTypes={factTypes} onEdit={setEditing} onReload={() => setReload((n) => n + 1)} />
    </div>
  )
}

function RulesForm({ factType, onDone }: { factType: AdminFactType; onDone: (saved?: AdminFactType) => void }) {
  const { run, busy } = useAdminAction()
  const [platform, setPlatform] = useState(pointsText(factType.platformPoints))
  const [suggested, setSuggested] = useState(pointsText(factType.suggestedPoints))
  const platformPoints = factType.scoresPlatform ? parsePoints(platform) : null
  const suggestedPoints = factType.platformOnly ? null : parsePoints(suggested)
  const valid = platformPoints !== undefined && suggestedPoints !== undefined

  const save = async () => {
    const saved = await run(
      "rules",
      (ctx) => scoringAdminApi.updateFactType(ctx, factType, { platformPoints, suggestedPoints }),
      "Pontos salvos. Valem para os próximos fatos."
    )
    if (saved) onDone(saved)
  }

  return (
    <Section title={`Pontos de ${factType.name}`} description="Vazio = não configurado; 0 desliga. Pontos já dados não mudam.">
      <div className="grid grid-cols-2 gap-2">
        <Field
          label="Regra da Plataforma"
          type="number"
          min={0}
          disabled={!factType.scoresPlatform}
          hint={factType.scoresPlatform ? undefined : "Não pontua na Plataforma."}
          invalid={platformPoints === undefined}
          value={factType.scoresPlatform ? platform : ""}
          onChange={(e) => setPlatform(e.target.value)}
        />
        <Field
          label="Regra sugerida"
          type="number"
          min={0}
          disabled={factType.platformOnly}
          hint={factType.platformOnly ? "Dá só Pontos da Plataforma." : undefined}
          invalid={suggestedPoints === undefined}
          value={factType.platformOnly ? "" : suggested}
          onChange={(e) => setSuggested(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => onDone()}>
          Cancelar
        </Button>
        <Button disabled={!valid || busy !== null} onClick={() => void save()}>
          Salvar
        </Button>
      </div>
    </Section>
  )
}

function ExclusiveIntegrationForm({ onCreated }: { onCreated: (created: AdminFactType) => void }) {
  const { run, busy } = useAdminAction()
  const [marcaId, setMarcaId] = useState("")
  const [name, setName] = useState("")
  const [suggested, setSuggested] = useState("")
  const suggestedPoints = parsePoints(suggested)
  const valid = Boolean(marcaId) && name.trim().length > 0 && suggestedPoints !== undefined

  const create = async () => {
    const created = await run(
      "exclusive",
      (ctx) => scoringAdminApi.createExclusiveIntegration(ctx, { marcaId, name, suggestedPoints }),
      "Integração exclusiva criada."
    )
    if (!created) return
    onCreated(created)
    setName("")
    setSuggested("")
  }

  return (
    <Section title="Criar Integração exclusiva" description="Tipo de fato que só essa Marca vê. Dá só Pontos da Marca.">
      <BrandSelect value={marcaId} onChange={setMarcaId} />
      <Field label="Nome" placeholder="Aula agendada no CRM" value={name} onChange={(e) => setName(e.target.value)} />
      <Field
        label="Regra sugerida"
        hint="Pontos da Marca por fato. Vazio = não configurado."
        type="number"
        min={0}
        invalid={suggestedPoints === undefined}
        value={suggested}
        onChange={(e) => setSuggested(e.target.value)}
      />
      <Button disabled={!valid || busy !== null} onClick={() => void create()}>
        Criar
      </Button>
    </Section>
  )
}

function CatalogTable({
  factTypes,
  onEdit,
  onReload,
}: {
  factTypes: AdminFactType[] | null
  onEdit: (factType: AdminFactType) => void
  onReload: () => void
}) {
  const brands = useAdminRegistry((s) => s.brands)
  const brandName = (marcaId: string) => brands.find((b) => b.id === marcaId)?.name ?? marcaId

  return (
    <Section title="Tipos de fato" description="Catálogo global e Integrações exclusivas. A Regra da Plataforma não aparece para as Marcas.">
      {factTypes === null ? (
        <div className="flex items-center gap-2">
          <p className="text-sm text-zinc-500">Catálogo não carregado.</p>
          <Button variant="outline" size="sm" onClick={onReload}>
            Recarregar
          </Button>
        </div>
      ) : factTypes.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhum Tipo de fato no catálogo.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo de fato</TableHead>
              <TableHead>Marca</TableHead>
              <TableHead className="text-right">Regra da Plataforma</TableHead>
              <TableHead className="text-right">Regra sugerida</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {factTypes.map((factType) => (
              <TableRow key={factType.key}>
                <TableCell>
                  {factType.name} {factType.campaignOnly && <Badge variant="outline">Só em Campanha</Badge>}
                </TableCell>
                <TableCell>{factType.marcaId ? brandName(factType.marcaId) : "Todas"}</TableCell>
                <TableCell className="text-right">{factType.scoresPlatform ? pointsLabel(factType.platformPoints) : "Não pontua"}</TableCell>
                <TableCell className="text-right">{factType.platformOnly ? "Não tem" : pointsLabel(factType.suggestedPoints)}</TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" onClick={() => onEdit(factType)}>
                    Editar
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  )
}
