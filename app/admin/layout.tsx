"use client"
import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ADMIN_HOME } from "@/lib/auth/admin-routing"
import { useAuthStore } from "@/lib/stores/auth"

// Only a Platform Admin sees the panel. The gateway checks every call again;
// this guard only spares everyone else a screen of refusals.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const access = useAuthStore((s) => s.adminAccess)
  const logout = useAuthStore((s) => s.logout)

  useEffect(() => {
    if (!user) router.replace(`/login?return=${encodeURIComponent(ADMIN_HOME)}`)
  }, [user, router])

  if (!user) return null
  if (access === "admin") return <div className="min-h-screen bg-zinc-50">{children}</div>

  const home = user.role === "creator" ? "/creator/dashboard" : "/dashboard"
  const message =
    access === undefined
      ? "Verificando acesso…"
      : access === "second_factor_required"
        ? "O painel de Admin exige segundo fator. Cadastre um autenticador na sua conta, saia e entre de novo."
        : access === "unknown"
          ? "Não foi possível confirmar seu acesso de Admin. Confira a conexão com o gateway."
          : "Sua conta não é Admin da plataforma."

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-md gap-4 p-6">
        <h1 className="text-lg font-semibold text-zinc-900">Painel de Admin</h1>
        <p className="text-sm text-zinc-500">{message}</p>
        {access !== undefined && (
          <div className="flex gap-2">
            <Button variant="outline" render={<Link href={home} />}>
              Voltar ao app
            </Button>
            <Button variant="ghost" onClick={logout}>
              Sair
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}
