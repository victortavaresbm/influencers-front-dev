"use client"

import { useEffect, useState } from "react"
import { useApi } from "@/lib/api/use-api"
import { listSections, listTemplates, type FormSection, type FormTemplate } from "@/lib/forms/form-api"

// The Platform's templates and sections, the same for every Brand: read once
// per page load. Demo logins have no catalog.
let templates: Promise<FormTemplate[]> | null = null
let sections: Promise<FormSection[]> | null = null

function useCatalog<T>(load: (request: ReturnType<typeof useApi>["request"]) => Promise<T[]>, cache: () => Promise<T[]> | null, keep: (p: Promise<T[]> | null) => void) {
  const api = useApi()
  const [items, setItems] = useState<T[]>([])
  useEffect(() => {
    if (!api.signedIn) return
    let cancelled = false
    let pending = cache()
    if (!pending) {
      pending = load(api.request)
      keep(pending)
    }
    pending.then(
      (loaded) => !cancelled && setItems(loaded),
      // A failed read is tried again on the next open.
      () => keep(null),
    )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.signedIn, api.request])
  return items
}

export function useFormTemplates() {
  return useCatalog(listTemplates, () => templates, (p) => (templates = p))
}

export function useFormSections() {
  return useCatalog(listSections, () => sections, (p) => (sections = p))
}
