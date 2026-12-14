"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { listBrandScoringRules, updateBrandScoringRule } from "@/lib/api/scoring"
import { useApi } from "@/lib/api/use-api"
import { type MessageKey, useI18n } from "@/lib/i18n"
import { brandTableRows, parsePoints, replaceRow, scoringErrorKey, type BrandTableRow, type ScoringBadge } from "@/lib/scoring/brand-table"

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
    const key = scoringErrorKey(apiErrorCode(err))
    return key ? t(key) : apiErrorMessage(t, err)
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
      <div className="p-5">
        <h2 className="text-sm font-semibold text-zinc-900">{t("settings.scoring")}</h2>
        <p className="mt-1 text-sm text-zinc-500">{t("settings.scoring.help")}</p>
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
                        <span className="tabular-nums text-sm text-zinc-900">{row.points ?? "—"}</span>
                      )}
                    </span>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}
