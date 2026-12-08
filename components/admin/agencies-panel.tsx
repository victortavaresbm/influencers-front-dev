"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CopyId } from "@/components/admin/accounts-panel"
import { Field, Section, useAdminAction } from "@/components/admin/admin-ui"
import { adminApi, isEmail } from "@/lib/api/admin"
import { isMarcaId } from "@/lib/api/client"
import { useAdminRegistry } from "@/lib/stores/admin"
import { isValidCpf } from "@/lib/validation/cpf"

// Assessorias (who acts for Creators) and the one Creator fix only the Admin
// makes: the CPF after the registration is Active.
export function AgenciesPanel() {
  const { run, busy } = useAdminAction()
  const agencies = useAdminRegistry((s) => s.agencies)
  const addAgency = useAdminRegistry((s) => s.addAgency)
  const [form, setForm] = useState({ name: "", memberEmail: "" })
  const [removal, setRemoval] = useState({ agencyId: "", memberId: "" })
  const [cpf, setCpf] = useState({ creatorId: "", cpf: "" })

  const create = async () => {
    const input = { name: form.name.trim(), memberEmail: form.memberEmail.trim().toLowerCase() }
    const agency = await run("agency", (ctx) => adminApi.createAgency(ctx, input), "Assessoria criada. O membro recebeu o convite.")
    if (!agency) return
    addAgency({ id: agency.id, name: agency.name, memberEmail: input.memberEmail })
    setForm({ name: "", memberEmail: "" })
  }

  const remove = async () => {
    const done = await run("remove", (ctx) => adminApi.removeAgencyMember(ctx, removal.agencyId.trim(), removal.memberId.trim()).then(() => true), "Membro removido.")
    if (done) setRemoval({ agencyId: removal.agencyId, memberId: "" })
  }

  const correctCpf = async () => {
    const done = await run("cpf", (ctx) => adminApi.correctCpf(ctx, cpf.creatorId.trim(), cpf.cpf).then(() => true), "CPF corrigido.")
    if (done) setCpf({ creatorId: "", cpf: "" })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        <Section title="Criar Assessoria" description="Cria a Assessoria e convida o primeiro membro pelo e-mail.">
          <Field label="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label="E-mail do membro" type="email" value={form.memberEmail} onChange={(e) => setForm({ ...form, memberEmail: e.target.value })} />
          <Button disabled={!form.name.trim() || !isEmail(form.memberEmail.trim()) || busy !== null} onClick={() => void create()}>
            Criar Assessoria
          </Button>
        </Section>

        <Section title="Remover membro da Assessoria">
          <Field label="Id da Assessoria" value={removal.agencyId} onChange={(e) => setRemoval({ ...removal, agencyId: e.target.value })} />
          <Field label="Id do membro" hint="O id do membro, não o do usuário." value={removal.memberId} onChange={(e) => setRemoval({ ...removal, memberId: e.target.value })} />
          <Button
            variant="destructive"
            disabled={!isMarcaId(removal.agencyId.trim()) || !isMarcaId(removal.memberId.trim()) || busy !== null}
            onClick={() => void remove()}
          >
            Remover membro
          </Button>
        </Section>

        <Section title="Corrigir CPF do Creator" description="Só para cadastro Ativo. O CPF antigo e o novo nunca voltam na resposta.">
          <Field label="Id do Creator" value={cpf.creatorId} onChange={(e) => setCpf({ ...cpf, creatorId: e.target.value })} />
          <Field label="CPF" placeholder="000.000.000-00" value={cpf.cpf} invalid={cpf.cpf !== "" && !isValidCpf(cpf.cpf)} onChange={(e) => setCpf({ ...cpf, cpf: e.target.value })} />
          <Button disabled={!isMarcaId(cpf.creatorId.trim()) || !isValidCpf(cpf.cpf) || busy !== null} onClick={() => void correctCpf()}>
            Corrigir CPF
          </Button>
        </Section>
      </div>

      <Section title="Assessorias criadas neste navegador">
        {agencies.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma ainda.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Assessoria</TableHead>
                <TableHead>Membro convidado</TableHead>
                <TableHead>Id</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {agencies.map((agency) => (
                <TableRow key={agency.id}>
                  <TableCell>{agency.name}</TableCell>
                  <TableCell>{agency.memberEmail}</TableCell>
                  <TableCell>
                    <CopyId value={agency.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>
    </div>
  )
}
