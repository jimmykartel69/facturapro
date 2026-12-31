import type { InvoiceItem } from '@/lib/types';
import { computeTotals, financialRows } from '@/lib/document-totals';
import { formatCurrency } from '@/lib/helpers';

export function InvoiceSummary({ items, discount, exempt }: {
  items: InvoiceItem[];
  discount: number;
  exempt: boolean;
}) {
  const totals = computeTotals(items, discount, exempt);
  return (
    <section aria-label="Récapitulatif financier" className="min-w-0 rounded-xl border border-[#d0deef] bg-[#f3f7fd] p-3 text-[#103b86]">
      <h3 className="mb-3 border-l-4 border-[#ffbe0b] pl-2 text-xs font-bold uppercase tracking-wide">Récapitulatif financier</h3>
      <dl className="space-y-2 text-sm tabular-nums">
        {financialRows(items, totals, exempt).map(({ label, value }) => (
          <div key={label} className={`flex justify-between gap-2 ${label.endsWith(' net') ? 'font-bold' : 'text-slate-700'}`}>
            <dt>{label}</dt><dd className="whitespace-nowrap">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-[#103b86] px-3 py-2 font-bold text-white">
        <span className="text-sm">TOTAL TTC</span>
        <span className="text-xl tabular-nums text-[#ffbe0b]">{formatCurrency(totals.totalTtc)}</span>
      </div>
    </section>
  );
}
