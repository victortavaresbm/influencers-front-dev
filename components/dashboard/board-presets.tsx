"use client"

import { useState } from "react"
import { Check, ChevronDown, LayoutGrid, Pencil, RotateCcw, Save, Star, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { sameLayout } from "@/lib/dashboard/layout"
import { useI18n } from "@/lib/i18n"
import { useDashboardStore } from "@/lib/stores/dashboard"

type Naming = { mode: "save" } | { mode: "rename"; id: string }

export function BoardPresets() {
  const { t } = useI18n()
  const cards = useDashboardStore((state) => state.cards)
  const presets = useDashboardStore((state) => state.presets)
  const defaultPresetId = useDashboardStore((state) => state.defaultPresetId)
  const activePresetId = useDashboardStore((state) => state.activePresetId)
  const savePreset = useDashboardStore((state) => state.savePreset)
  const renamePreset = useDashboardStore((state) => state.renamePreset)
  const deletePreset = useDashboardStore((state) => state.deletePreset)
  const applyPreset = useDashboardStore((state) => state.applyPreset)
  const updatePreset = useDashboardStore((state) => state.updatePreset)
  const setDefaultPreset = useDashboardStore((state) => state.setDefaultPreset)
  const [menuOpen, setMenuOpen] = useState(false)
  const [naming, setNaming] = useState<Naming | null>(null)
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)

  const active = presets.find((preset) => preset.id === activePresetId)
  const label = active?.name ?? t("dashboard.presets")

  function openSave() {
    setNaming({ mode: "save" })
    setName("")
    setError(null)
  }

  function openRename(id: string, current: string) {
    setNaming({ mode: "rename", id })
    setName(current)
    setError(null)
  }

  function confirm() {
    const trimmed = name.trim()
    if (!trimmed) return
    if (naming?.mode === "save") {
      const saved = savePreset(trimmed)
      if (!saved) {
        setError(t("dashboard.presetDuplicate"))
        return
      }
    } else if (naming?.mode === "rename") {
      const renamed = renamePreset(naming.id, trimmed)
      if (!renamed) {
        setError(t("dashboard.presetDuplicate"))
        return
      }
    }
    setNaming(null)
  }

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger
          render={
            <Button type="button" variant="outline" size="sm" className="max-w-56" aria-label={t("dashboard.presetsTitle")} />
          }
        >
          <LayoutGrid />
          <span className="truncate">{label}</span>
          <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("dashboard.presetsTitle")}</DropdownMenuLabel>
            {presets.length === 0 ? (
              <p className="px-1.5 py-1.5 text-sm text-muted-foreground">{t("dashboard.presetsEmpty")}</p>
            ) : (
              presets.map((preset) => {
                const isDefault = preset.id === defaultPresetId
                const isActive = preset.id === activePresetId
                const dirty = isActive && !sameLayout(cards, preset.cards)
                return (
                  <DropdownMenuSub key={preset.id}>
                    <DropdownMenuSubTrigger
                      onClick={(event) => {
                        if (event.detail === 0) return
                        applyPreset(preset.id)
                        setMenuOpen(false)
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">{preset.name}</span>
                      {dirty ? <Badge variant="outline">{t("dashboard.presetDirty")}</Badge> : null}
                      {isDefault ? <Badge variant="secondary">{t("dashboard.presetDefault")}</Badge> : null}
                      {isActive ? <Check /> : null}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="min-w-52">
                      <DropdownMenuItem
                        disabled={isActive && !dirty}
                        onClick={() => applyPreset(preset.id)}
                      >
                        {dirty ? <RotateCcw /> : <Check />}
                        {dirty ? t("dashboard.presetRevert") : t("dashboard.presetOpen")}
                      </DropdownMenuItem>
                      {dirty ? (
                        <DropdownMenuItem onClick={() => updatePreset(preset.id)}>
                          <Save />
                          {t("dashboard.presetUpdate")}
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem disabled={isDefault} onClick={() => setDefaultPreset(preset.id)}>
                        <Star />
                        {t("dashboard.presetSetDefault")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openRename(preset.id, preset.name)}>
                        <Pencil />
                        {t("dashboard.presetRename")}
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => deletePreset(preset.id)}>
                        <Trash2 />
                        {t("dashboard.presetDelete")}
                      </DropdownMenuItem>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )
              })
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={openSave}>
            <Save />
            {t("dashboard.presetSave")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={naming !== null}
        onOpenChange={(open) => {
          if (!open) setNaming(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {naming?.mode === "rename" ? t("dashboard.presetRenameTitle") : t("dashboard.presetSaveTitle")}
            </DialogTitle>
            {naming?.mode === "save" ? <DialogDescription>{t("dashboard.presetSaveHelp")}</DialogDescription> : null}
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="board-preset-name">{t("dashboard.presetName")}</Label>
            <Input
              id="board-preset-name"
              value={name}
              placeholder={t("dashboard.presetNamePlaceholder")}
              aria-invalid={error ? true : undefined}
              autoFocus
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  confirm()
                }
              }}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNaming(null)}>
              {t("dashboard.presetCancel")}
            </Button>
            <Button type="button" disabled={!name.trim()} onClick={confirm}>
              {t("dashboard.presetConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
