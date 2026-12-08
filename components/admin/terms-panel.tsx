"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, Section, formatDate, useAdminAction } from "@/components/admin/admin-ui"
import { adminApi, termsProblems, type TermsVersion } from "@/lib/api/admin"
import { ApiError, apiFetch } from "@/lib/api/client"
import { useAdminRegistry } from "@/lib/stores/admin"

const TERMS_CURRENT = "/v1/identity/me/terms/current"

// null: nothing published yet. undefined: could not read.
async function readCurrentTerms(getToken: () => Promise<string | null>): Promise<TermsVersion | null | undefined> {
  try {
    const ctx = { baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "", token: await getToken(), marcaId: null }
    return await apiFetch<TermsVersion>(ctx, "GET", TERMS_CURRENT)
  } catch (err) {
    return err instanceof ApiError && err.code === "terms_not_published" ? null : undefined
  }
}

export function TermsPanel() {
  const { run, busy, getToken } = useAdminAction()
  const published = useAdminRegistry((s) => s.terms)
  const addTerms = useAdminRegistry((s) => s.addTerms)
  const [current, setCurrent] = useState<TermsVersion | null | undefined>(undefined)
  const [form, setForm] = useState({ version: new Date().toISOString().slice(0, 7), termsUrl: "", privacyUrl: "" })
  const problems = termsProblems(form)

  useEffect(() => {
    let alive = true
    void readCurrentTerms(getToken).then((terms) => {
      if (alive) setCurrent(terms)
    })
    return () => {
      alive = false
    }
  }, [getToken])

  const publish = async () => {
    const terms = await run("publish", (ctx) => adminApi.publishTerms(ctx, form), `Termos ${form.version} publicados e em vigor.`)
    if (!terms) return
    addTerms(terms)
    setCurrent(terms)
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      <Section
        title="Publicar versão dos termos"
        description="Vale na hora. Creators que não aceitaram a nova versão recebem o pedido de aceite. Versão publicada não muda: para corrigir, publique outra."
      >
        <Field label="Versão" hint="Ex.: 2027-01. Até 50 caracteres." value={form.version} invalid={problems.includes("version")} onChange={(e) => setForm({ ...form, version: e.target.value })} />
        <Field label="URL dos termos de uso" placeholder="https://" value={form.termsUrl} invalid={form.termsUrl !== "" && problems.includes("termsUrl")} onChange={(e) => setForm({ ...form, termsUrl: e.target.value })} />
        <Field label="URL da política de privacidade" placeholder="https://" value={form.privacyUrl} invalid={form.privacyUrl !== "" && problems.includes("privacyUrl")} onChange={(e) => setForm({ ...form, privacyUrl: e.target.value })} />
        <Button disabled={problems.length > 0 || busy !== null} onClick={() => void publish()}>
          Publicar
        </Button>
      </Section>

      <div className="space-y-4">
        <Section title="Em vigor">
          {current === undefined ? (
            <p className="text-sm text-zinc-500">Não foi possível ler a versão atual.</p>
          ) : current === null ? (
            <p className="text-sm text-amber-700">Nenhuma versão publicada. O cadastro de Creator fica travado até publicar.</p>
          ) : (
            <TermsRow terms={current} />
          )}
        </Section>
        {published.length > 0 && (
          <Section title="Publicadas neste navegador">
            <ul className="space-y-3">
              {published.map((terms) => (
                <li key={terms.version}>
                  <TermsRow terms={terms} />
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  )
}

function TermsRow({ terms }: { terms: TermsVersion }) {
  return (
    <div className="text-sm">
      <p className="font-medium">
        {terms.version} <span className="font-normal text-zinc-500">· {formatDate(terms.publishedAt)}</span>
      </p>
      <p className="truncate">
        <a className="underline" href={terms.termsUrl} target="_blank" rel="noreferrer">
          Termos
        </a>{" "}
        ·{" "}
        <a className="underline" href={terms.privacyUrl} target="_blank" rel="noreferrer">
          Privacidade
        </a>
      </p>
    </div>
  )
}
