"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { createCustomDelivery, listBrandScoringRules, updateBrandScoringRule, updateCustomDelivery, type BrandScoringRule } from "@/lib/api/scoring"
import { useApi } from "@/lib/api/use-api"
import { type MessageKey, useI18n } from "@/lib/i18n"
import { brandTableRows, parsePoints, replaceRow, scoringErrorKey, type BrandTableRow, type ScoringBadge } from "@/lib/scoring/brand-table"
import { CUSTOM_DELIVERY_NAME_MAX, customDeliveryErrorKey, customDeliveryProblemKey, readCustomDeliveryForm, upsertRow } from "@/lib/scoring/custom-delivery"

const BADGE_LABEL: Record<ScoringBadge, MessageKey> = {
  suggested: "settings.scoring.suggested",
  customized: "settings.scoring.customized",
  unset: "settings.scoring.unset",
}

interface Loaded {
  marcaId: string | null
  rows: BrandTableRow[]
  error: unknown
}

// The Marca's scoring table, read from and written to the gamification only:
// no mock store behind it. Isolation between Marcas is the backend's; the
// screen only sends the active Marca.
export function ScoringRulesPanel() {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  // What the Member is typing, by fact type key, until saved.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  // The Entrega personalizada being created ("new") or edited (its row).
  const [delivery, setDelivery] = useState<BrandTableRow | "new" | null>(null)

  useEffect(() => {
    let cancelled = false
    listBrandScoringRules(request).then(
      (rules) => {
        if (!cancelled) setLoaded({ marcaId, rows: brandTableRows(rules), error: null })
      },
      (err: unknown) => {
        if (!cancelled) setLoaded({ marcaId, rows: [], error: err })
      }
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request])

  const current = loaded?.marcaId === marcaId ? loaded : null

  const errorText = (err: unknown) => {
    const code = apiErrorCode(err)
    const key = customDeliveryErrorKey(code) ?? scoringErrorKey(code)
    return key ? t(key) : apiErrorMessage(t, err)
  }

  const deliverySaved = (saved: BrandScoringRule, created: boolean) => {
    setLoaded((prev) => (prev ? { ...prev, rows: upsertRow(prev.rows, saved) } : prev))
    setDelivery(null)
    toast.add({ type: "success", title: t(created ? "settings.scoring.customDelivery.created" : "settings.scoring.saved"), description: saved.name })
  }

  const save = async (row: BrandTableRow) => {
    const points = parsePoints(drafts[row.key] ?? "")
    if (points === null) {
      toast.add({ type: "error", title: t("settings.scoring.error.invalidPoints"), description: row.name })
      return
    }
    setSaving(row.key)
    try {
      const updated = await updateBrandScoringRule(request, row.key, points)
      setLoaded((prev) => (prev ? { ...prev, rows: replaceRow(prev.rows, updated) } : prev))
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[row.key]
        return next
      })
      toast.add({ type: "success", title: t("settings.scoring.saved"), description: row.name })
    } catch (err) {
      toast.add({ type: "error", title: errorText(err), description: row.name })
    } finally {
      setSaving(null)
    }
  }

  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">{t("settings.scoring")}</h2>
          <p className="mt-1 text-sm text-zinc-500">{t("settings.scoring.help")}</p>
        </div>
        {current && current.error === null && (
          <Button size="sm" onClick={() => setDelivery("new")}>
            {t("settings.scoring.customDelivery.new")}
          </Button>
        )}
      </div>
      {!current ? (
        <p className="px-5 pb-5 text-sm text-zinc-500">{t("settings.scoring.loading")}</p>
      ) : current.error !== null ? (
        <p className="px-5 pb-5 text-sm text-zinc-500">{errorText(current.error)}</p>
      ) : current.rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-zinc-500">{t("settings.scoring.empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">{t("settings.scoring.factType")}</TableHead>
              <TableHead className="pr-5 text-right">{t("settings.scoring.points")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {current.rows.map((row) => {
              const draft = drafts[row.key]
              const value = draft ?? (row.points === null ? "" : String(row.points))
              const changed = draft !== undefined && draft !== (row.points === null ? "" : String(row.points))
              return (
                <TableRow key={row.key}>
                  <TableCell className="pl-5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-zinc-900">{row.name}</span>
                      <Badge variant="outline">{t(BADGE_LABEL[row.badge])}</Badge>
                      {row.kind === "custom_delivery" && <Badge variant="secondary">{t("settings.scoring.customDelivery")}</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="pr-5">
                    <span className="flex items-center justify-end gap-2">
                      {row.editable ? (
                        <>
                          <Input
                            type="text"
                            inputMode="numeric"
                            aria-label={`${t("settings.scoring.points")} — ${row.name}`}
                            className="w-24 text-right tabular-nums"
                            value={value}
                            placeholder="—"
                            onChange={(event) => setDrafts((prev) => ({ ...prev, [row.key]: event.target.value }))}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" && changed) void save(row)
                            }}
                          />
                          <Button size="sm" variant="outline" disabled={!changed || saving === row.key} onClick={() => void save(row)}>
                            {t("settings.scoring.save")}
                          </Button>
                        </>
                      ) : (
                        <>
                          <span className="tabular-nums text-sm text-zinc-900">{row.points ?? "—"}</span>
                          {row.kind === "custom_delivery" && (
                            <Button size="sm" variant="outline" onClick={() => setDelivery(row)}>
                              {t("settings.scoring.customDelivery.edit")}
                            </Button>
                          )}
                        </>
                      )}
                    </span>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {delivery && (
        <CustomDeliveryDialog
          key={delivery === "new" ? "new" : delivery.key}
          editing={delivery === "new" ? null : delivery}
          onClose={() => setDelivery(null)}
          onSave={(input) =>
            delivery === "new" ? createCustomDelivery(request, input) : updateCustomDelivery(request, delivery.key, input)
          }
          onSaved={(saved) => deliverySaved(saved, delivery === "new")}
          errorText={errorText}
        />
      )}
    </Card>
  )
}

// Creates or edits an Entrega personalizada: name and Pontos da Marca. No
// delete, anywhere: future point entries point to it, so zero turns it off.
function CustomDeliveryDialog({
  editing,
  onClose,
  onSave,
  onSaved,
  errorText,
}: {
  editing: BrandTableRow | null
  onClose: () => void
  onSave: (input: { name: string; points: number }) => Promise<BrandScoringRule>
  onSaved: (saved: BrandScoringRule) => void
  errorText: (err: unknown) => string
}) {
  const { t } = useI18n()
  const [name, setName] = useState(editing?.name ?? "")
  const [points, setPoints] = useState(editing?.points == null ? "" : String(editing.points))
  const [busy, setBusy] = useState(false)
  const form = readCustomDeliveryForm(name, points)
  // Says what is wrong only once the Member typed something.
  const problem = !form.ok && (name !== "" || points !== "") ? t(customDeliveryProblemKey(form.problem)) : null

  const submit = async () => {
    if (!form.ok || busy) return
    setBusy(true)
    try {
      onSaved(await onSave(form.input))
    } catch (err) {
      toast.add({ type: "error", title: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(editing ? "settings.scoring.customDelivery.editTitle" : "settings.scoring.customDelivery.createTitle")}</DialogTitle>
          <DialogDescription>{t("settings.scoring.customDelivery.help")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="custom-delivery-name">{t("settings.scoring.customDelivery.name")}</Label>
            <Input
              id="custom-delivery-name"
              value={name}
              maxLength={CUSTOM_DELIVERY_NAME_MAX}
              placeholder={t("settings.scoring.customDelivery.namePlaceholder")}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="custom-delivery-points">{t("settings.scoring.points")}</Label>
            <Input
              id="custom-delivery-points"
              type="text"
              inputMode="numeric"
              className="w-24 text-right tabular-nums"
              value={points}
              onChange={(event) => setPoints(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void submit()
              }}
            />
          </div>
          {problem && <p className="text-sm text-red-600">{problem}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("settings.scoring.customDelivery.cancel")}
          </Button>
          <Button disabled={!form.ok || busy} onClick={() => void submit()}>
            {t(editing ? "settings.scoring.save" : "settings.scoring.customDelivery.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
