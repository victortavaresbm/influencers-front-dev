"use client"
import { useState } from "react"
import { Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { Field, Section, formatDate } from "@/components/admin/admin-ui"
import { isEmail } from "@/lib/api/admin"
import { useAdminRegistry } from "@/lib/stores/admin"

const EMPTY = { email: "", password: "", firstName: "", lastName: "" }

// 16 characters from an unambiguous alphabet.
function randomPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
}

// Creates Clerk users to sign in as: an Owner for a Marca, a Manager, a
// Creator. The account only joins a Marca through an invitation.
export function AccountsPanel() {
  const accounts = useAdminRegistry((s) => s.accounts)
  const addAccount = useAdminRegistry((s) => s.addAccount)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)

  const valid = isEmail(form.email.trim()) && form.password.length >= 8

  const create = async () => {
    setBusy(true)
    try {
      // The route reads the Clerk session cookie and checks the Admin itself.
      const res = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const body = (await res.json().catch(() => ({}))) as { id?: string; email?: string; name?: string; error?: string }
      if (!res.ok || !body.id) throw new Error(body.error ?? `Erro ${res.status}`)
      addAccount({ id: body.id, email: body.email ?? form.email, name: body.name ?? "" })
      toast.add({ type: "success", title: `Conta criada: ${body.email}` })
      setForm(EMPTY)
    } catch (err) {
      toast.add({ type: "error", title: err instanceof Error ? err.message : "Não foi possível criar a conta." })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      <Section
        title="Criar conta"
        description="Cria o usuário no Clerk com e-mail já verificado. Para entrar numa Marca, convide o e-mail na aba Marcas ou Permissões."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          <Field label="Sobrenome" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        </div>
        <Field
          label="E-mail"
          type="email"
          hint="No Clerk de desenvolvimento, use +clerk_test (ex.: dono+clerk_test@exemplo.com): o código por e-mail é sempre 424242."
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <div className="flex items-end gap-2">
          <Field
            className="flex-1"
            label="Senha"
            hint="Mínimo 8 caracteres. Anote: ela não aparece de novo."
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Button variant="outline" className="mb-5" onClick={() => setForm({ ...form, password: randomPassword() })}>
            Gerar
          </Button>
        </div>
        <Button disabled={!valid || busy} onClick={() => void create()}>
          {busy ? "Criando…" : "Criar conta"}
        </Button>
        <p className="text-xs text-zinc-500">
          Tornar alguém Admin não passa pela API: rode <code>infra/scripts/dev-services.sh admin &lt;clerk_user_id&gt;</code>.
        </p>
      </Section>

      <Section title="Contas criadas neste navegador">
        {accounts.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma ainda.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>E-mail</TableHead>
                <TableHead>Nome</TableHead>
                <TableHead>Clerk id</TableHead>
                <TableHead>Criada em</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell>{account.email}</TableCell>
                  <TableCell>{account.name || "—"}</TableCell>
                  <TableCell>
                    <CopyId value={account.id} />
                  </TableCell>
                  <TableCell>{formatDate(account.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>
    </div>
  )
}

export function CopyId({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <code className="text-xs">{value}</code>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Copiar id"
        onClick={() => {
          void navigator.clipboard.writeText(value)
          toast.add({ type: "success", title: "Id copiado" })
        }}
      >
        <Copy />
      </Button>
    </span>
  )
}
