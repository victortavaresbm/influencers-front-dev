"use client"

import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"

export function CommunityLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false)
  // The wizard only renders in the browser after the Campaign loads.
  const link = `${window.location.origin}${path}`
  const copy = async () => {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="flex max-w-xl items-center gap-2 rounded-xl bg-zinc-50 py-1.5 pr-1.5 pl-3">
      <p className="min-w-0 flex-1 text-sm break-all text-zinc-700">{link}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
        {copied ? <Check /> : <Copy />}
        {copied ? "Copiado" : "Copiar"}
      </Button>
    </div>
  )
}
