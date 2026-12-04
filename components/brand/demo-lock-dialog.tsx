"use client"
import { CalendarCheck, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { useAuthStore } from "@/lib/stores/auth"

// Shown when an avulsa brand opens a feature outside Creator Search: it invites
// the brand to book a demo so the team enables the full plan. There is no demo
// backend yet, so booking just acknowledges the request.
export function DemoLockDialog({
  feature,
  onOpenChange,
}: {
  feature: string | null
  onOpenChange: (open: boolean) => void
}) {
  const email = useAuthStore((s) => s.user?.email)
  const schedule = () => {
    toast.add({
      type: "success",
      title: "Pedido de demonstração enviado",
      description: email
        ? `Nossa equipe entra em contato em ${email} para agendar.`
        : "Nossa equipe entra em contato para agendar.",
    })
    onOpenChange(false)
  }
  return (
    <Dialog open={feature !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-zinc-100">
            <Lock className="size-5 text-zinc-700" />
          </div>
          <DialogTitle>Desbloqueie {feature ?? "este recurso"}</DialogTitle>
          <DialogDescription>
            Sua conta avulsa já tem o Creator Search. {feature ?? "Este recurso"} faz parte do plano completo da WeSell —
            agende uma demonstração e nossa equipe libera o restante para a sua marca.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Agora não
          </Button>
          <Button onClick={schedule}>
            <CalendarCheck className="size-4" /> Agendar demonstração
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
