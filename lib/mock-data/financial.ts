import { MISSING } from "../format"

export type PaymentStatus = "pendente" | "aprovado" | "pago" | "cancelado"

export interface PaymentOrder {
  id: string
  organizationId: string
  campaignId: string
  campaignName: string
  creatorId: string
  creatorName: string
  creatorHandle: string
  avatar: string
  description: string
  amount: number
  status: PaymentStatus
  dueDate: string
  paidAt?: string
  invoice?: string
  createdAt: string
}

export interface FinancialSummary {
  totalContracted: number
  totalApproved: number
  totalPaid: number
  totalPending: number
  totalRevenue: number
  roi: number
}

// Payments have no backend yet.
export const PAYMENT_ORDERS: PaymentOrder[] = []

export const FINANCIAL_SUMMARY: Record<string, FinancialSummary> = {}

export type FinanceTotalKey = "contracted" | "paid" | "pending" | "revenue"

// The four finance totals. Without a summary for the Marca each one reads
// "—": there is no source, and "0" would claim nothing was spent.
export function financeTotals(summary: FinancialSummary | undefined): { key: FinanceTotalKey; label: string; value: string }[] {
  const money = (value: number | undefined) => (value === undefined ? MISSING : `R$ ${value.toLocaleString("pt-BR")}`)
  return [
    { key: "contracted", label: "Total contratado", value: money(summary?.totalContracted) },
    { key: "paid", label: "Total pago", value: money(summary?.totalPaid) },
    { key: "pending", label: "Pendente", value: money(summary?.totalPending) },
    { key: "revenue", label: "Receita gerada", value: money(summary?.totalRevenue) },
  ]
}
