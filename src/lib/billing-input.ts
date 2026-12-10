import { z } from 'zod';

export const BILLING_LINE_TYPES = ['supply', 'labor', 'service', 'travel', 'discount'] as const;
export type BillingLineType = (typeof BILLING_LINE_TYPES)[number];

export function isBillingLineType(value: unknown): value is BillingLineType {
  return typeof value === 'string' && (BILLING_LINE_TYPES as readonly string[]).includes(value);
}

export function validLinePrice(lineType: unknown, price: number): boolean {
  return isBillingLineType(lineType) && Number.isFinite(price) &&
    Math.abs(price) <= 1_000_000_000 &&
    (lineType === 'discount' ? price < 0 : price >= 0);
}

// A commercial discount cannot create a negative taxable base (or a credit
// note). For a VAT-exempt document all lines belong to the same base.
export function validBillingBalance(
  items: Array<{ quantity: number; unitPrice: number; tvaRate?: number }>,
  vatExempt = false,
): boolean {
  const bases = new Map<number, number>();
  for (const item of items) {
    const rate = vatExempt ? 0 : Number(item.tvaRate ?? 20);
    const amount = item.quantity * item.unitPrice;
    if (!Number.isFinite(rate) || !Number.isFinite(amount)) return false;
    bases.set(rate, (bases.get(rate) ?? 0) + amount);
  }
  return items.length > 0 && [...bases.values()].every(base => base >= -0.000001);
}

// Validation on the server: the browser cannot be trusted for totals or item values.
const billingItemSchema = z.object({
  lineType: z.enum(BILLING_LINE_TYPES).default('service'),
  designation: z.string().trim().min(1).max(255),
  description: z.string().trim().max(2000).nullable().optional(),
  quantity: z.coerce.number().finite().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(50).optional(),
  unitPrice: z.coerce.number().finite().min(-1_000_000_000).max(1_000_000_000),
  tvaRate: z.coerce.number().finite().min(0).max(100).optional(),
}).refine(item => validLinePrice(item.lineType, item.unitPrice), { message: 'Prix négatif réservé aux remises commerciales.' });

const itemsSchema = z.array(billingItemSchema).min(1).max(150);

export function parseBillingItems(value: unknown, vatExempt = false) {
  const parsed = itemsSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false as const, error: 'Lignes du devis invalides : désignation, quantité, prix ou TVA incorrect.' };
  }
  if (!validBillingBalance(parsed.data, vatExempt)) {
    return { ok: false as const, error: 'Les remises ne peuvent pas dépasser le montant des lignes du même taux de TVA.' };
  }
  return { ok: true as const, items: parsed.data };
}
