"use client"

import { useState } from "react"
import { ScrollText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { getApplicationTerms, publishApplicationTerms, type ApplicationTermsVersion } from "@/lib/api/application-terms"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"

const MAX_LENGTH = 20000

// The Brand's application terms: the Creator accepts the current version when
// sending a form. Each publication is a new version; none is ever edited.
export function ApplicationTermsButton() {
  const { t } = useI18n()
  const api = useApi()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState<ApplicationTermsVersion | null>(null)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Reads the current version each time the dialog opens.
  const openDialog = async () => {
    setOpen(true)
    setBusy(true)
    try {
      const terms = await getApplicationTerms(api.request)
      setCurrent(terms)
      setText(terms?.body ?? "")
      setError(null)
    } catch (err) {
      setError(apiErrorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const publish = async () => {
    setBusy(true)
    try {
      const published = await publishApplicationTerms(api.request, text.trim())
      setCurrent(published)
      setError(null)
      toast.add({ type: "success", title: `Termos publicados na versão ${published.version}` })
      setOpen(false)
    } catch (err) {
      setError(apiErrorCode(err) === "application_terms_invalid" ? "Escreva os termos, com até 20.000 caracteres." : apiErrorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const unchanged = text.trim() === (current?.body ?? "").trim()

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => void openDialog()}>
        <ScrollText />
        Termos de candidatura
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Termos de candidatura</DialogTitle>
            <DialogDescription>
              {current
                ? `Versão ${current.version}, publicada em ${formatDateBR(current.publishedAt)}. Publicar cria a versão ${current.version + 1}; quem já se candidatou continua com a versão que aceitou.`
                : "A Marca ainda não publicou termos. O Creator aceita os termos ao enviar o formulário."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={text}
            maxLength={MAX_LENGTH}
            rows={12}
            disabled={busy}
            onChange={(event) => setText(event.target.value)}
            placeholder="Escreva aqui as regras da candidatura: uso de imagem, contato, prazos..."
          />
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              {t("pages.cancel")}
            </Button>
            <Button type="button" size="sm" disabled={busy || !text.trim() || unchanged} onClick={() => void publish()}>
              Publicar nova versão
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
