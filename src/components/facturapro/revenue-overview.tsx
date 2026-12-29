'use client';

import { useId, useState } from 'react';
import { CalendarDays, Download, TrendingUp, FileDown } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatCurrency } from '@/lib/helpers';
import type { RevenueOverviewData } from '@/lib/types';

const compactAmount = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

type Period = {year:number;month:number};
export function RevenueOverview({ initial, period, setPeriod }: {
  initial: RevenueOverviewData;
  period: Period | null;
  setPeriod: (period:Period)=>void;
}) {
  const month = period?.month ?? 0;
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState(false);
  const yearId = useId();

  const [mode, setMode] = useState<'monthly' | 'cumulative'>('monthly');
  const year = period?.year ?? initial.year;
  const isCurrentYear = year === initial.year;
  // Reuse the initial dashboard response: no duplicate request for the current year.
  const history = useApiQuery<RevenueOverviewData>(`/api/dashboard/revenue?year=${year}`, !isCurrentYear);
  const data = isCurrentYear ? initial : history.data;
  async function download(format: 'pdf' | 'csv') {
    setBusy(format);
    setFailed(false);
    try {
      const response = await fetch(`/api/dashboard/report?year=${year}&month=${month}&format=${format}`, { cache: 'no-store' });
      if (!response.ok || !response.headers.get('content-type')?.includes(format)) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `CR-${year}${month ? '-' + String(month).padStart(2, '0') : ''}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setFailed(true);
    } finally {
      setBusy('');
    }
  }
  const cumulative = mode === 'cumulative';
  const gridColor = 'var(--border)';
  const textColor = 'var(--muted-foreground)';
  const axis = {
    tick: { fontSize: 12, fill: textColor },
    axisLine: { stroke: gridColor }, tickLine: { stroke: gridColor },
  };
  const tooltip = <Tooltip
    formatter={(value: number) => [formatCurrency(value), cumulative ? 'CA cumulé TTC' : 'CA mensuel TTC']}
    labelStyle={{ fontWeight: 600, color: 'var(--foreground)' }}
    contentStyle={{ borderRadius: 8, border: `1px solid ${gridColor}`, background: 'var(--card)', color: 'var(--foreground)' }}
  />;

  const selected = month ? data?.monthlyRevenue[month-1]?.revenue : data?.annualRevenue;
  const best = data?.monthlyRevenue.reduce((a,b)=>a.revenue>=b.revenue?a:b);
  return (
    <div id="revenue" className="grid min-w-0 scroll-mt-20 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0 space-y-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold"><TrendingUp size={18} className="text-primary"/>Chiffre d’affaires</h3>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <label htmlFor={yearId} className="text-sm font-medium">Année</label>
            <select id={yearId} value={year} disabled={!!busy} onChange={event => setPeriod({year:Number(event.target.value),month})}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring">
              {initial.availableYears.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div aria-live="polite" aria-atomic="true">
            <p className="text-sm text-muted-foreground">CA annuel TTC · par date d’émission</p>
            <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{data ? formatCurrency(data.annualRevenue) : '—'}</p>
            <p className="mt-1 text-xs text-muted-foreground">{data ? `${data.paidInvoiceCount} facture${data.paidInvoiceCount > 1 ? 's' : ''} payée${data.paidInvoiceCount > 1 ? 's' : ''}` : 'Chargement de l’année…'}</p>
          </div>
          <div role="group" aria-label="Affichage du chiffre d’affaires" className="flex w-fit gap-1 rounded-lg bg-muted p-1">
            <Button size="sm" variant={!cumulative ? 'default' : 'ghost'} aria-pressed={!cumulative} onClick={() => setMode('monthly')}>Mensuel</Button>
            <Button size="sm" variant={cumulative ? 'default' : 'ghost'} aria-pressed={cumulative} onClick={() => setMode('cumulative')}>Cumul</Button>
          </div>
        </div>

      <div className="space-y-4" aria-busy={!isCurrentYear && history.isFetching}>
        {!isCurrentYear && history.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700">
          <span>Impossible de charger le chiffre d&apos;affaires de {year}.</span>
          <Button variant="outline" size="sm" onClick={() => { void history.refetch(); }}>Réessayer</Button>
        </div>}
        {!data && !history.error && <p role="status" className="flex h-48 sm:h-52 items-center justify-center text-sm text-muted-foreground">Chargement du chiffre d&apos;affaires…</p>}
        {data && <>
          {data.paidInvoiceCount === 0 && <p className="text-sm text-muted-foreground">Aucune facture payée émise en {year}.</p>}
          {data.paidInvoiceCount > 0 && <div className="h-48 sm:h-52 w-full" role="img" aria-label={`${cumulative ? 'Cumul du chiffre d’affaires' : 'Chiffre d’affaires mensuel'} ${year}, total ${formatCurrency(data.annualRevenue)}. Détail accessible dans le tableau ci-dessous.`}>
            <ResponsiveContainer width="100%" height="100%">
              {cumulative ? (
                <AreaChart data={data.monthlyRevenue} margin={{ left: 8, right: 8 }} accessibilityLayer>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="month" {...axis} />
                  <YAxis {...axis} width={54} tickFormatter={value => `${compactAmount.format(value)} €`} />
                  {tooltip}
                  <Area type="monotone" dataKey="cumulativeRevenue" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              ) : (
                <BarChart data={data.monthlyRevenue} margin={{ left: 8, right: 8 }} accessibilityLayer>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="month" {...axis} />
                  <YAxis {...axis} width={54} tickFormatter={value => `${compactAmount.format(value)} €`} />
                  {tooltip}
                  <Bar maxBarSize={50} dataKey="revenue" fill="var(--primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>}
          <details className="border-t pt-3 text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium">Voir les montants mois par mois</summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full tabular-nums">
                <caption className="sr-only">Chiffre d&apos;affaires TTC {year}, mensuel et cumulé</caption>
                <thead><tr className="border-b"><th scope="col" className="py-2 text-left">Mois</th><th scope="col" className="text-right">CA mensuel TTC</th><th scope="col" className="text-right">Cumul TTC</th></tr></thead>
                <tbody>{data.monthlyRevenue.map(month => <tr key={month.month} className="border-b last:border-0"><th scope="row" className="py-2 text-left font-normal">{month.month}</th><td className="text-right">{formatCurrency(month.revenue)}</td><td className="text-right font-medium">{formatCurrency(month.cumulativeRevenue)}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </>}
      </div>
      </section>
      <aside id="report-panel" className="scroll-mt-20 min-w-0 space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <h3 className="flex items-center gap-2 font-semibold"><FileDown size={18} className="text-primary"/>Compte rendu détaillé</h3>
        <div className="rounded-xl bg-sky-50 p-4 text-slate-900">
          <label className="block text-xs font-medium text-slate-600">Période du rapport
            <select className="mt-2 block h-10 w-full rounded-md border bg-white px-2 text-sm" disabled={!!busy}
              value={month} onChange={event => setPeriod({year,month:Number(event.target.value)})}>
              <option value={0}>Année {year}</option>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i+1}>
                {new Date(year,i,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}
              </option>)}
            </select>
          </label>
          <p className="mt-4 text-xs text-slate-600">CA TTC de la période</p>
          <p aria-live="polite" className="text-2xl font-bold tracking-tight tabular-nums">{selected == null?'—':formatCurrency(selected)}</p>
          <p className="mt-1 text-xs text-slate-600">Factures payées par date d’émission</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['pdf','csv'] as const).map(format =>
            <Button className="flex-1" key={format} size="sm" variant={format === 'pdf' ? 'default' : 'outline'}
              disabled={!!busy} onClick={() => void download(format)}>
              <Download aria-hidden="true" />
              {busy === format ? 'Préparation…' : format === 'pdf' ? 'Télécharger PDF' : 'CSV (Excel)'}
            </Button>)}
          {failed && <p className="w-full text-sm text-destructive" role="alert">Échec du téléchargement. Vérifiez votre connexion et réessayez.</p>}
        </div>
        <div className="space-y-3 border-t pt-4 text-sm">
          <h4 className="font-semibold">Repères de {year}</h4>
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Moyenne par facture payée</span><strong>{data?.paidInvoiceCount?formatCurrency(data.annualRevenue/data.paidInvoiceCount):'—'}</strong></div>
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Meilleur mois</span><strong>{best && best.revenue>0?best.month+' · '+formatCurrency(best.revenue):'—'}</strong></div>
        </div>
      </aside>
    </div>
  );
}
