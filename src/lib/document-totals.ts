import { quoteGrossTtc, quoteDiscountRateForTarget } from './devis-pricing';

type BillingItem = { quantity: number; unitPrice: number; tvaRate: number; lineType?: string };

export interface TotalsBreakdown {
  grossHt: number;
  discountRate: number;
  discountAmount: number;
  netHt: number;
  vatByRate: Array<{ rate: number; amount: number }>;
  totalVat: number;
  totalTtc: number;
}

function toNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizePdfText(value: string): string {
  // PDFKit + Helvetica may render thin/non-breaking spaces as unexpected glyphs (e.g. "/").
  return value
    .replace(/\u202f/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+€/g, ' €')
    .trim();
}

function fmtCur(amount: number): string {
  return normalizePdfText(
    new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount),
  );
}

function fmtPercent(value: number): string {
  return normalizePdfText(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(value));
}

export function computeTotals(
  items: BillingItem[],
  globalDiscount: number,
  ae: boolean,
  targetTotalTtc?: number | null,
): TotalsBreakdown {
  const grossHt = items.reduce((sum, item) => sum + toNum(item.quantity) * toNum(item.unitPrice), 0);
  const discountRate = targetTotalTtc != null
    ? quoteDiscountRateForTarget(quoteGrossTtc(items, ae), targetTotalTtc)
    : clamp(toNum(globalDiscount), 0, 100);
  const discountAmount = grossHt * (discountRate / 100);
  const netHt = Math.max(0, grossHt - discountAmount);

  const vatMap = new Map<number, number>();
  if (!ae) {
    const ratio = grossHt > 0 ? netHt / grossHt : 1;

    for (const item of items) {
      const lineGross = toNum(item.quantity) * toNum(item.unitPrice);
      const lineNet = lineGross * ratio;
      const rate = Math.max(0, toNum(item.tvaRate));
      if (rate <= 0 || lineNet === 0) continue;
      const lineVat = lineNet * (rate / 100);
      vatMap.set(rate, (vatMap.get(rate) ?? 0) + lineVat);
    }
  }

  const vatByRate = Array.from(vatMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rate, amount]) => ({ rate, amount }));

  const totalVat = vatByRate.reduce((sum, line) => sum + line.amount, 0);
  const totalTtc = netHt + totalVat;

  return {
    grossHt,
    discountRate,
    discountAmount,
    netHt,
    vatByRate,
    totalVat,
    totalTtc,
  };
}

export function financialRows(items: BillingItem[], totals: TotalsBreakdown, ae: boolean) {
  const discounts = items.flatMap((item, index) => {
    const amount = toNum(item.quantity) * toNum(item.unitPrice);
    return item.lineType === 'discount' && amount < 0 ? [{ line: index + 1, amount }] : [];
  });
  const lineTotal = discounts.reduce((sum, d) => sum + d.amount, 0);
  // Pricing already includes negative lines. Only reconstruct the pre-discount display.
  const rows = [{ label: ae ? 'Total TTC brut' : 'Total HT brut', value: fmtCur(totals.grossHt - lineTotal) }];
  if (discounts.length > 4) {
    rows.push({ label: `Remises commerciales (${discounts.length} lignes)`, value: fmtCur(lineTotal) });
  } else {
    for (const d of discounts) {
      rows.push({ label: `Remise commerciale · ligne n° ${d.line}`, value: fmtCur(d.amount) });
    }
  }
  if (totals.discountAmount > 0) {
    rows.push({
      label: `Remise globale (${fmtPercent(totals.discountRate)}%)`,
      value: `- ${fmtCur(totals.discountAmount)}`,
    });
  }

  rows.push({ label: ae ? 'Total TTC net' : 'Total HT net', value: fmtCur(totals.netHt) });

  if (!ae) {
    for (const vat of totals.vatByRate) {
      rows.push({ label: `TVA ${fmtPercent(vat.rate)}%`, value: fmtCur(vat.amount) });
    }
    rows.push({ label: 'Total TVA', value: fmtCur(totals.totalVat) });
  } else {
    rows.push({ label: 'TVA', value: 'Non applicable' });
  }

  return rows;
}
