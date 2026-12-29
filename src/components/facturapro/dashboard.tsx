'use client';

import { useShallow } from 'zustand/react/shallow';

import { useState } from 'react';
import { ArrowUpRight, Euro, FileText, ReceiptText, Users, Plus, RefreshCw, Clock3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Receipts } from './receipts';
import { RevenueOverview } from './revenue-overview';
import { useApiQuery } from '@/hooks/use-api-query';
import type { DashboardData } from '@/lib/types';
import { useAppStore } from '@/lib/store';
import { formatCurrency } from '@/lib/helpers';

type Preview = (DashboardData['recentInvoices'][number] | DashboardData['recentDevis'][number]) & { deadline?: string };
type Activity = DashboardData & {dueInvoices: Preview[]; openQuotes: Preview[]};
const statuses: Record<string,[string,string]> = {
  paid:['Payée','bg-emerald-50 text-emerald-800'],
  converted:['Converti','bg-sky-50 text-sky-800'],
  accepted:['Accepté','bg-emerald-50 text-emerald-800'],
  sent:['Envoyé','bg-amber-50 text-amber-900'],
  overdue:['En retard','bg-rose-50 text-rose-800'],
  refused:['Refusé','bg-rose-50 text-rose-800'],
  cancelled:['Annulée','bg-slate-100 text-slate-700'],
  draft:['Brouillon','bg-slate-100 text-slate-700'],
};
export function Dashboard() {
  const {
    setShowDevisForm,
    setShowInvoiceForm,
    setSelectedDevisId,
    setSelectedInvoiceId,
    setPage,
  } = useAppStore(useShallow(s => ({ setShowDevisForm: s.setShowDevisForm, setShowInvoiceForm: s.setShowInvoiceForm, setSelectedDevisId: s.setSelectedDevisId, setSelectedInvoiceId: s.setSelectedInvoiceId, setPage: s.setPage })));
  const query = useApiQuery<Activity>('/api/dashboard');
  const [period,setPeriod] = useState<{year:number;month:number}|null>(null);
  const [due,setDue] = useState(false);
  const [open,setOpen] = useState(false);
  const dashboardData = query.data;
  if (!dashboardData) return <div className="space-y-4">
    <h2 className="text-2xl font-bold">Tableau de bord</h2>
    {query.error ? <><p role="alert">{query.error.message}</p><Button onClick={() => { void query.refetch(); }}>Réessayer</Button></> : <p role="status">Chargement…</p>}
  </div>;

  const data = dashboardData;
  const now = new Date();
  const paris = {timeZone:'Europe/Paris'};
  const month = Number(now.toLocaleString('fr-FR',{...paris,month:'numeric'}));
  const previous = data.monthlyRevenue[month-2]?.revenue;
  const delta = previous ? (data.currentMonthRevenue/previous-1)*100 : null;
  function jump(id:string) {
    document.getElementById(id)?.scrollIntoView({block:'nearest'});
  }
  const metrics = [
    {title:'CA du mois',value:formatCurrency(data.currentMonthRevenue),icon:Euro,
      note:delta===null?'Factures payées · TTC':delta.toLocaleString('fr-FR',{maximumFractionDigits:1,signDisplay:'exceptZero'})+' % vs mois précédent',
      color:'bg-white/15 text-white',action:()=>{setPeriod({year:data.revenueOverview.currentYear,month});jump('report-panel')}},
    {title:'Devis en cours',value:data.devisCount,icon:FileText,note:'Brouillons et devis envoyés',color:'bg-amber-50 text-amber-700',
      action:()=>{setOpen(true);jump('devis')}},
    {title:'À encaisser',value:formatCurrency(data.unpaidAmount),icon:ReceiptText,
      note:data.unpaidInvoices ? data.unpaidInvoices+' facture'+(data.unpaidInvoices>1?'s impayées':' impayée'):'Aucun impayé',
      color:data.unpaidInvoices?'bg-rose-50 text-rose-700':'bg-emerald-50 text-emerald-700',action:()=>{setDue(true);jump('invoices')}},
    {title:'Clients',value:data.activeClients,icon:Users,note:'Voir le répertoire',color:'bg-violet-50 text-violet-700',action:()=>setPage('clients')},
  ];
  function documents(kind:'invoices'|'devis') {
    const bills=kind==='invoices';
    const filtered=bills?due:open;
    const setFiltered=bills?setDue:setOpen;
    const rows:Preview[]=filtered?(bills?data.dueInvoices:data.openQuotes)??[]:bills?data.recentInvoices:data.recentDevis;
    const count=bills?data.unpaidInvoices:data.devisCount;
    const Icon=bills?ReceiptText:FileText;
    return <section id={kind} className="min-w-0 scroll-mt-20 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold"><Icon size={18} className="text-primary"/>{bills?'Factures':'Devis'}</h3>
        <Button size="sm" variant="ghost" className="text-xs text-primary" onClick={()=>setPage(kind)}>Voir tout <ArrowUpRight/></Button>
      </div>
      <div className="flex gap-4 border-b text-xs font-medium">
        {[false,true].map(flag=><button key={String(flag)} aria-pressed={filtered===flag} onClick={()=>setFiltered(flag)}
          className={'cursor-pointer border-b-2 pb-2 '+(filtered===flag?'border-primary text-primary':'border-transparent text-muted-foreground')}>
          {flag?(bills?'Impayées':'En cours')+' ('+count+')':bills?'Récentes':'Récents'}
        </button>)}
      </div>
      {filtered && count>5 && <p className="pt-2 text-xs text-muted-foreground">Les 5 premières échéances sur {count}</p>}
      {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">{filtered?(bills?'Aucune facture impayée':'Aucun devis en cours'):bills?'Aucune facture':'Aucun devis'}</p>}
      <div className="divide-y">
        {rows.map(row=>{
          const [label,tone]=statuses[row.status]??[row.status,'bg-muted'];
          return <button key={row.id} className="flex w-full cursor-pointer flex-wrap items-center gap-2 rounded-md py-3 text-left hover:bg-muted/60 sm:gap-4"
            onClick={()=>{setPage(kind); if(bills)setSelectedInvoiceId(row.id);else setSelectedDevisId(row.id)}}>
            <span className="min-w-24 flex-1">
              <span className="block truncate text-sm font-medium">{row.client.company || row.client.name}</span>
              <span className="block text-xs text-muted-foreground">{row.number}</span>
              {row.deadline && <span className="mt-1 flex items-center gap-1 text-xs"><Clock3 size={12}/>{bills?'Échéance':'Validité'} {new Date(row.deadline).toLocaleDateString('fr-FR',{timeZone:'UTC'})}</span>}
            </span>
            <span className={'rounded-full px-2 py-1 text-[11px] font-medium '+tone}>{bills && row.status==='sent'?'Envoyée':label}</span>
            <span className="text-right text-sm font-semibold tabular-nums sm:min-w-24">{formatCurrency(row.totalTtc)}</span>
          </button>
        })}
      </div>
    </section>
  }
  return <div className="mx-auto max-w-[1660px] space-y-4 sm:space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Tableau de bord</h2>
        <p className="mt-1 text-sm capitalize text-muted-foreground">{now.toLocaleDateString('fr-FR',{...paris,dateStyle:'full'})}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1 sm:gap-2">
        <Button variant="ghost" size="icon" aria-label="Actualiser le tableau" disabled={query.isFetching} onClick={()=>void query.refetch()}><RefreshCw className={query.isFetching?'animate-spin':''}/></Button>
        <Button size="sm" onClick={()=>{setSelectedDevisId(null);setShowDevisForm(true)}}><Plus/>Nouveau devis</Button>
        <Button size="sm" variant="outline" onClick={()=>{setSelectedInvoiceId(null);setShowInvoiceForm(true)}}><Plus/>Facture</Button>
      </div>
    </div>
    {query.error && <p role="alert">Actualisation impossible. Les données affichées peuvent être anciennes.</p>}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map(({title,value,note,icon:Icon,color,action},i)=>
        <button key={title} onClick={action} className={'group relative flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border p-3 text-left shadow-sm transition hover:border-primary hover:shadow-md sm:p-5 '+(i?'bg-card':'border-transparent bg-gradient-to-br from-blue-950 via-blue-900 to-sky-600 text-white')}>
          {!i && <span aria-hidden className="absolute -right-14 -bottom-28 size-52 rounded-full border-[24px] border-white/5 ring-[24px] ring-white/5"/>}
          <span className="flex w-full items-center gap-2 text-xs font-medium sm:text-sm">
            <span className={'rounded-lg p-1.5 sm:p-2 '+color}><Icon size={17}/></span>{title}
            <ArrowUpRight size={16} className="ml-auto hidden opacity-50 group-hover:opacity-100 sm:block"/>
          </span>
          <strong className="mt-3 max-w-full text-lg tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{value}</strong>
          <span className={'mt-1 text-xs '+(i?'text-muted-foreground':'text-blue-100')}>{note}</span>
        </button>)}
    </div>
    <Receipts/>
    <RevenueOverview initial={data.revenueOverview} period={period} setPeriod={setPeriod}/>
    <div className="grid gap-4 xl:grid-cols-2">{documents('invoices')}{documents('devis')}</div>
  </div>
}
