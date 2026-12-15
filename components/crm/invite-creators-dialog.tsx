"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { inviteCreators, type CreatorInvitation } from "@/lib/api/creator-invitations"
import { apiErrorMessage } from "@/lib/api/errors"
import { ApiError } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { MAX_BATCH, buildTargets, exceedsBatch, isEmail, needsEmail } from "@/lib/invitations/creator-invitations"

export interface Invitee {
  id: string
  name: string
  email: string
}

// Sends the invitations of the selected Creators. The ones the identity
// answers as missing e-mail stay here, with a field to type it; the others
// have already gone.
export function InviteCreatorsDialog({
  open,
  creators,
  onOpenChange,
  onInvited,
}: {
  open: boolean
  creators: Invitee[]
  onOpenChange: (open: boolean) => void
  onInvited: (invited: CreatorInvitation[]) => void
}) {
  const { t } = useI18n()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("invitations.sheet.title")}</DialogTitle>
          <DialogDescription>{t("invitations.sheet.help")}</DialogDescription>
        </DialogHeader>
        {open && <InviteForm creators={creators} onClose={() => onOpenChange(false)} onInvited={onInvited} />}
      </DialogContent>
    </Dialog>
  )
}

function InviteForm({ creators, onClose, onInvited }: { creators: Invitee[]; onClose: () => void; onInvited: (invited: CreatorInvitation[]) => void }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [remaining, setRemaining] = useState(creators)
  // The Creators the identity could not address: the Member types their e-mail.
  const [missing, setMissing] = useState<string[]>([])
  // E-mails stay in memory only: never in localStorage nor in a log.
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  // Creators whose Meta e-mail the Member is replacing.
  const [changing, setChanging] = useState<string[]>([])
  const tooMany = exceedsBatch(remaining.length)

  const asking = needsEmail(remaining, missing)

  const send = async () => {
    setError(null)
    if (tooMany) return
    const toCheck = [...asking, ...remaining.filter((creator) => changing.includes(creator.id))]
    if (toCheck.some((creator) => !isEmail(typed[creator.id] ?? ""))) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setSending(true)
    try {
      const batch = await inviteCreators(request, buildTargets(remaining, typed))
      if (batch.invited.length > 0) {
        onInvited(batch.invited)
        toast.add({ type: "success", title: t("invitations.sheet.sentTitle", { count: batch.invited.length }) })
      }
      const left = needsEmail(remaining, batch.missingEmail)
      if (left.length === 0) {
        onClose()
        return
      }
      setRemaining(left)
      setMissing(left.map((creator) => creator.id))
    } catch (err) {
      // A refused target refuses the whole batch and the problem names it in ref.
      const ref = err instanceof ApiError && typeof err.problem?.ref === "string" ? err.problem.ref : null
      const who = remaining.find((creator) => creator.id === ref)
      const reason = apiErrorMessage(t, err)
      setError(who ? t("invitations.sheet.refused", { name: who.name, reason }) : reason)
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {asking.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-zinc-800">{t("invitations.sheet.pending")}</p>
          {asking.map((creator) => (
            <div key={creator.id} className="space-y-1.5">
              <Label htmlFor={`invite-email-${creator.id}`}>{t("invitations.sheet.emailLabel", { name: creator.name })}</Label>
              <Input
                id={`invite-email-${creator.id}`}
                type="email"
                autoComplete="off"
                value={typed[creator.id] ?? ""}
                aria-invalid={invalid && !isEmail(typed[creator.id] ?? "")}
                onChange={(event) => setTyped((current) => ({ ...current, [creator.id]: event.target.value }))}
              />
            </div>
          ))}
          {invalid && <p className="text-sm text-red-600">{t("invitations.sheet.emailInvalid")}</p>}
        </div>
      )}
      {asking.length === 0 && (
        <ul className="space-y-3 text-sm text-zinc-700">
          {remaining.map((creator) => {
            const replacing = changing.includes(creator.id)
            return (
              <li key={creator.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{creator.name}</span>
                  {creator.email.trim() && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setChanging((current) => (replacing ? current.filter((id) => id !== creator.id) : [...current, creator.id]))
                        if (replacing) setTyped((current) => ({ ...current, [creator.id]: "" }))
                      }}
                    >
                      {replacing ? t("invitations.sheet.useMetaEmail") : t("invitations.sheet.changeEmail")}
                    </Button>
                  )}
                </div>
                {creator.email.trim() && !replacing && (
                  <p className="text-xs text-zinc-500">
                    {t("invitations.sheet.metaEmail")}: {creator.email}
                  </p>
                )}
                {replacing && (
                  <Input
                    type="email"
                    autoComplete="off"
                    aria-label={t("invitations.sheet.newEmail")}
                    placeholder={t("invitations.sheet.newEmail")}
                    value={typed[creator.id] ?? ""}
                    aria-invalid={invalid && !isEmail(typed[creator.id] ?? "")}
                    onChange={(event) => setTyped((current) => ({ ...current, [creator.id]: event.target.value }))}
                  />
                )}
              </li>
            )
          })}
          {invalid && <p className="text-sm text-red-600">{t("invitations.sheet.emailInvalid")}</p>}
        </ul>
      )}
      {tooMany && <p role="alert" className="text-sm text-red-600">{t("invitations.sheet.tooMany", { max: MAX_BATCH, count: remaining.length })}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("invitations.sheet.close")}
        </Button>
        <Button type="button" onClick={send} disabled={sending || tooMany || remaining.length === 0}>
          {sending ? t("invitations.sheet.sending") : t("invitations.sheet.send")}
        </Button>
      </DialogFooter>
    </>
  )
}
