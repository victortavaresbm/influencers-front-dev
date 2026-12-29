// The Admin panel's answers to the gateway's error codes. The panel is an
// internal tool: its copy is pt-BR only. Pure, so it runs under `node --test`.
import { ApiError } from "../api/client"
import { SCORING_ADMIN_ERRORS } from "../api/scoring-admin"

export const ADMIN_ERRORS: Record<string, string> = {
  admin_required: "Sua conta não é Admin da plataforma.",
  second_factor_required: "Rotas de Admin exigem segundo fator. Ative um autenticador na sua conta e entre de novo.",
  brand_address_taken: "Esse endereço já é ou já foi de uma Marca.",
  invalid_brand_name: "Nome da Marca inválido.",
  invalid_brand_address: "Endereço inválido: 3 a 63 letras, números e hífens.",
  invalid_cnpj: "CNPJ inválido: informe os 14 dígitos, com dígito verificador correto.",
  // Never names the other Marca nor its Owner.
  cnpj_taken: "Já existe uma Marca com esse CNPJ.",
  brand_not_found: "Marca não encontrada.",
  brand_not_released: "A Marca ainda não foi liberada. Libere-a antes de convidar Membros ou mudar Plano e Módulos.",
  brand_awaiting_release: "A Marca foi criada pelo Admin e só aguarda a liberação: não há o que recusar.",
  unknown_plan: "Esse Plano não existe no identity.",
  unknown_module: "Módulo fora do catálogo.",
  plan_change_requires_confirmation: "A troca de Plano apaga ajustes manuais. Confirme para seguir.",
  unknown_reason: "Motivo de suspensão inválido.",
  terms_version_exists: "Essa versão dos termos já foi publicada. Publique outra.",
  invalid_terms_version: "Versão vazia ou URL que não é https absoluta.",
  invalid_coin_offer: "Nome (1 a 80), preço e moedas (mínimo 1) obrigatórios.",
  invalid_coin_price: "O preço mínimo é 1 moeda.",
  invalid_coin_adjustment: "Ajuste inválido: crédito exige validade futura; débito não leva validade.",
  reason_required: "Informe o motivo.",
  brand_already_released: "Essa Marca já está liberada. Recarregue o detalhe.",
  brand_already_not_released: "Essa Marca já foi recusada; o primeiro motivo fica. Só a liberação desfaz a recusa.",
  invalid_cpf: "CPF inválido.",
  billing_setup_required: "A cobrança foi salva, mas a liberação ainda não a recebeu. Espere alguns segundos e clique em Liberar de novo.",
  billing_setup_incomplete: "Faltam dados da cobrança. Preencha os campos marcados.",
  invalid_billing_setup: "Valor, percentual ou início da cobrança fora do permitido.",
  invalid_billing_profile: "Razão social longa demais ou e-mail de cobrança inválido.",
  billing_provider_rejected: "O Asaas recusou os dados de cobrança. Nada foi salvo: confira e tente de novo.",
  subscription_not_found: "A Marca não tem Assinatura.",
  subscription_not_active: "A Assinatura não está ativa: a Marca ainda não foi liberada ou já foi encerrada.",
  invalid_end_date: "Data inválida: não pode ser antes do início da cobrança, em um mês já fechado nem depois de 2100.",
  invalid_cursor: "A lista de leads mudou de página. Recarregue a lista.",
  invalid_query: "Filtro inválido na lista de leads.",
  invalid_closing_page: "A lista de Fechamentos não foi aceita. Recarregue a lista.",
  closing_not_found: "Fechamento não encontrado.",
  closing_not_approved: "O Fechamento não está mais aprovado.",
  invoice_invalid_type: "Arquivo inválido: envie a nota em PDF ou XML.",
  // The finance and the gateway name the same limit differently.
  content_too_large: "Arquivo grande demais: a nota pode ter até 10 MB.",
  body_too_large: "Arquivo grande demais: a nota pode ter até 10 MB.",
  invoice_storage_unavailable: "O armazenamento das notas está fora do ar. Tente de novo em instantes.",
  invoice_not_found: "Nota não encontrada.",
  invoice_required: "Falta nota nova para esta cobrança: anexe a nota e lance de novo.",
  charge_cancellation_pending: "Há um cancelamento em curso: espere o Asaas confirmar.",
  billing_profile_pending:
    "O Asaas ainda não confirmou o cadastro de cobrança da Marca. Salve a configuração de novo (o Dono faz isso em Financeiro, nos dados de cobrança) e lance outra vez.",
  cancellation_reason_required: "Informe o motivo do cancelamento.",
  cancellation_reason_invalid: "Motivo do cancelamento inválido: até 500 caracteres.",
  charge_not_found: "Cobrança não encontrada.",
  charge_not_open: "Essa cobrança não está aberta: não há o que cancelar.",
  charge_already_paid: "O pagamento entrou: essa cobrança não pode mais ser cancelada.",
  charge_active: "Há uma cobrança que ainda pode ser paga: cancele antes de devolver.",
  return_reason_required: "Informe o motivo da devolução.",
  return_reason_invalid: "Motivo da devolução inválido: até 500 caracteres.",
  correction_key_reused: "Esse envio já foi registrado com outros dados. Confira as diferenças registradas.",
  closing_not_paid: "O Fechamento não está pago: devolva ao Dono em vez de registrar a diferença.",
  correction_target_required: "Escolha um Creator ou a Assinatura, um dos dois.",
  adjustment_reason_required: "Informe o motivo.",
  adjustment_reason_invalid: "Motivo inválido: até 500 caracteres.",
  adjustment_amount_invalid: "Valor inválido.",
  creator_not_visible: "Esse Creator não está no Fechamento nem tem Vínculo com a Marca.",
  malformed_request: "A API não entendeu o pedido. Recarregue a página e tente de novo.",
  route_not_found: "O gateway não conhece essa rota neste ambiente.",
  ...SCORING_ADMIN_ERRORS,
}

// undefined for a code the panel does not know: the caller falls back to the
// app's generic messages.
export function adminErrorMessage(err: unknown): string | undefined {
  return err instanceof ApiError ? ADMIN_ERRORS[err.code] : undefined
}
