export const DEFAULT_APPLICATION_TERMS = `# Termos e Condições

Ao se candidatar, você confirma que leu e concorda com as regras desta marca.

## Uso de imagem e conteúdo

- O conteúdo publicado na parceria pode ser republicado pela marca nos canais oficiais, com crédito ao creator.
- A marca pode usar o material em anúncios durante a campanha e por até 90 dias depois do fim.

## Conduta

- Siga o briefing, as hashtags obrigatórias e as restrições de cada campanha.
- Não publique conteúdo enganoso, ofensivo ou que infrinja direitos de terceiros.

## Dados

- Os dados do perfil e da candidatura são usados para avaliar a participação e operar a parceria.
- Você pode pedir a exclusão desses dados depois que a parceria terminar.

## Pagamento e entregas

- Valores, prazos e entregáveis seguem o combinado em cada campanha.
- O pagamento depende da entrega aprovada pela marca.
`

export function applicationTermsMarkdown(markdownByOrg: Record<string, string>, organizationId: string) {
  if (Object.prototype.hasOwnProperty.call(markdownByOrg, organizationId)) return markdownByOrg[organizationId]
  return DEFAULT_APPLICATION_TERMS
}

export function termsDigest(value: string) {
  let hash = 5381
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash, 33) ^ value.charCodeAt(index)
  }
  return (hash >>> 0).toString(36)
}

export function acceptanceKey(actorId: string, organizationId: string, markdown: string) {
  return `${actorId}:${organizationId}:${termsDigest(markdown)}`
}

export function hasAcceptedTerms(
  acceptedByKey: Record<string, true>,
  actorId: string,
  organizationId: string,
  markdown: string,
) {
  if (!markdown.trim()) return true
  return acceptedByKey[acceptanceKey(actorId, organizationId, markdown)] === true
}
