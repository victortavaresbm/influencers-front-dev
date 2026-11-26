"use client"

import { useCallback, useState, useSyncExternalStore } from "react"
import { TermsAcceptanceDialog } from "@/components/applications/terms-acceptance-dialog"
import { applicationTermsMarkdown, hasAcceptedTerms } from "@/lib/application-terms"
import { useApplicationTermsStore } from "@/lib/stores/application-terms"

function subscribeHydration(onStoreChange: () => void) {
  const unsubHydrate = useApplicationTermsStore.persist.onHydrate(onStoreChange)
  const unsubFinish = useApplicationTermsStore.persist.onFinishHydration(onStoreChange)
  return () => {
    unsubHydrate()
    unsubFinish()
  }
}

export function useTermsGate(actorId: string) {
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => useApplicationTermsStore.persist.hasHydrated(),
    () => false,
  )
  const markdownByOrg = useApplicationTermsStore((state) => state.markdownByOrg)
  const acceptedByKey = useApplicationTermsStore((state) => state.acceptedByKey)
  const [checked, setChecked] = useState(false)
  const [prompt, setPrompt] = useState<{
    organizationId: string
    organizationName: string
    markdown: string
    action: () => void
  } | null>(null)

  const needsAcceptance = useCallback(
    (organizationId: string) => {
      if (!hydrated) return false
      const markdown = applicationTermsMarkdown(markdownByOrg, organizationId)
      if (!markdown.trim()) return false
      return !hasAcceptedTerms(acceptedByKey, actorId, organizationId, markdown)
    },
    [actorId, acceptedByKey, hydrated, markdownByOrg],
  )

  const request = useCallback(
    (input: { organizationId: string; organizationName: string; action: () => void }) => {
      const state = useApplicationTermsStore.getState()
      const markdown = applicationTermsMarkdown(state.markdownByOrg, input.organizationId)
      if (!markdown.trim() || hasAcceptedTerms(state.acceptedByKey, actorId, input.organizationId, markdown)) {
        input.action()
        return
      }
      setChecked(false)
      setPrompt({ ...input, markdown })
    },
    [actorId],
  )

  const dialog = (
    <TermsAcceptanceDialog
      open={prompt !== null}
      markdown={prompt?.markdown ?? ""}
      brand={prompt?.organizationName ?? ""}
      checked={checked}
      onCheckedChange={setChecked}
      onOpenChange={(open) => {
        if (!open) {
          setPrompt(null)
          setChecked(false)
        }
      }}
      onAccept={() => {
        if (!prompt) return
        useApplicationTermsStore.getState().accept(actorId, prompt.organizationId, prompt.markdown)
        const action = prompt.action
        setPrompt(null)
        action()
      }}
    />
  )

  return { request, dialog, hydrated, needsAcceptance }
}
