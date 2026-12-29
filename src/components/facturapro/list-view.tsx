'use client';

import { useState, type ReactNode } from 'react';
import { Search, X, ArrowDownWideNarrow, Wallet, Clock3, CircleCheck, FileText, Users, Phone, Mail } from 'lucide-react';
import { Input } from '@/components/ui/input';

import { formatCurrency, formatDate } from '@/lib/helpers';
import { computeDocumentTotalTtc } from '@/lib/revenue';
import type { Invoice, Devis, ClientWithCounts } from '@/lib/types';

type Doc = Invoice | Devis;
const statuses:Record<string,[string,string]> = {
  draft:['Brouillon','bg-slate-100 text-slate-700'],
  sent:['Envoyé','bg-amber-50 text-amber-900'],
  paid:['Payée','bg-emerald-50 text-emerald-800'],
  converted:['Converti','bg-sky-50 text-sky-800'],
  accepted:['Accepté','bg-emerald-50 text-emerald-800'],
  refused:['Refusé','bg-rose-50 text-rose-800'],
  overdue:['En retard','bg-rose-50 text-rose-800'],
  cancelled:['Annulée','bg-slate-100 text-slate-700'],
};

export function Toolbar({search,change,sort,order,kind,children}:{
  search:string;change:(s:string)=>void;sort:string;order:(s:string)=>void;
  kind:'invoice'|'devis'|'client';children?:ReactNode;
}) {
  const people=kind==='client';
  const hint=people?'Nom, société, ville, téléphone ou e-mail':'Numéro, client ou chantier';
  return <div className="flex flex-wrap items-center gap-3">
    <div className="relative min-w-0 flex-[1_1_260px]">
      <Search size={16} className="absolute left-3 top-3 text-muted-foreground"/>
      <Input aria-label={'Rechercher par '+hint} placeholder={hint} value={search}
        onChange={e=>change(e.target.value)} className="h-10 rounded-xl bg-card px-9"/>
      {search && <button className="absolute right-2 top-2 p-1" aria-label="Effacer la recherche" onClick={()=>change('')}><X size={16}/></button>}
    </div>
    <div className="flex flex-wrap gap-1 empty:hidden">{children}</div>
    <label className="flex h-10 items-center gap-2 rounded-xl border bg-card px-3 text-sm shadow-xs">
      <ArrowDownWideNarrow size={16} className="text-primary"/>
      <select aria-label="Trier par" className="bg-card" value={sort} onChange={e=>order(e.target.value)}>
        <option value="recent">Ajouts récents</option>
        <option value="name">Client A → Z</option>
        {people?<option value="city">Ville A → Z</option>:<>
          <option value="issue">Émission récente</option>
          <option value="deadline">{kind==='invoice'?'Échéance':'Fin de validité'} croissante</option>
        </>}
      </select>
    </label>
  </div>
}

function Metrics({items}:{items:[typeof Users,string,string,string][]}) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
    {items.map(([Icon,title,value,note],i)=><div key={title} className={'flex min-w-0 items-center gap-3 rounded-2xl border p-4 shadow-sm sm:p-5 '+(i?'bg-card':'col-span-2 border-transparent bg-gradient-to-br from-blue-950 via-blue-900 to-sky-600 text-white lg:col-span-1')}>
      <span className={'hidden rounded-xl p-2.5 sm:block '+(!i?'bg-white/15':i===1?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700')}><Icon size={20}/></span>
      <div className="min-w-0">
        <p className="text-xs font-medium">{title}</p>
        <p className="my-1 text-lg font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{value}</p>
        <p className={'text-xs '+(i?'text-muted-foreground':'text-blue-100')}>{note}</p>
      </div>
    </div>)}
  </div>
}

export function ContactsSummary({rows}:{rows:ClientWithCounts[]}) {
  return <Metrics items={[
    [Users,'Clients affichés',String(rows.length),'Sur cette page'],
    [Phone,'Téléphone',String(rows.filter(c=>c.phone?.trim()).length),'Fiches avec numéro'],
    [Mail,'E-mail',String(rows.filter(c=>c.email?.trim()).length),'Fiches avec adresse'],
  ]}/>
}

export function DocumentSummary({rows,bills}:{rows:Doc[];bills:boolean}) {
  const total=(docs:Doc[])=>formatCurrency(docs.reduce((a,d)=>a+Math.round(computeDocumentTotalTtc(d)*100),0)/100);
  const done=rows.filter(d=>bills?d.status==='paid':['accepted','converted'].includes(d.status));
  const pending=rows.filter(d=>bills?['sent','overdue'].includes(d.status):['sent','draft'].includes(d.status));
  const count=(docs:Doc[])=>docs.length+(bills?(docs.length>1?' factures':' facture'):' devis');
  return <Metrics items={[
    [bills?Wallet:FileText,'Total affiché TTC',total(rows),count(rows)+' · statuts affichés'],
    [CircleCheck,bills?'Payées':'Acceptés ou convertis',total(done),count(done)],
    [Clock3,bills?'À encaisser':'Devis en cours',total(pending),count(pending)],
  ]}/>
}

const columns='grid-cols-[minmax(0,1fr)_minmax(0,max-content)] items-center gap-3 px-4 py-4 @min-[890px]:grid-cols-[minmax(0,1fr)_100px_125px_100px_126px_116px] sm:px-5';

export function DocumentRows<T extends Doc>({rows,bills,show,actions}:{
  rows:T[];bills:boolean;show:(id:string)=>void;actions:(row:T)=>ReactNode;
}) {
  const [today]=useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}));
  const end=bills?'Échéance':'Validité';
  return <div className="@container divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">
    <div className={columns+' hidden bg-muted/60 text-xs font-medium text-muted-foreground @min-[890px]:grid'}>
      <span>Client et référence</span><span>Émission</span><span>{end}</span><span>Statut</span>
      <span className="text-right">Montant TTC</span><span className="text-center">Actions</span>
    </div>
    {rows.map(d=>{
      const deadline='dueDate' in d?d.dueDate:d.validUntil;
      const active=bills?['sent','overdue'].includes(d.status):['draft','sent'].includes(d.status);
      const days=Math.round((Date.parse(deadline.slice(0,10))-Date.parse(today))/86400000);
      const alert=active && days<=7;
      const [label,tone]=statuses[d.status]??[d.status,'bg-muted'];
      return <article key={d.id} className={columns+' grid transition-colors hover:bg-sky-50/50'}>
        <button className="min-w-0 cursor-pointer text-left hover:text-primary" onClick={()=>show(d.id)}>
          <span className="block truncate text-sm font-semibold">{d.client.company||d.client.name}</span>
          {d.client.company && <span className="block truncate text-xs text-muted-foreground">{d.client.name}</span>}
          <span className="block text-xs font-medium text-primary">{d.number}</span>
          {d.siteReference && <span title={d.siteReference} className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{d.siteReference}</span>}
        </button>
        <div className="col-span-2 flex gap-1 text-xs text-muted-foreground @min-[890px]:col-auto @min-[890px]:text-sm">
          <span className="@min-[890px]:hidden">Émission</span>{formatDate(d.issueDate)}
        </div>
        <div className={'text-xs @min-[890px]:text-sm '+(alert?(days<0?'font-medium text-rose-700':'font-medium text-amber-700'):'text-muted-foreground')}>
          <span className="@min-[890px]:hidden">{end} </span>{formatDate(deadline)}
          {alert && <span className="block text-xs">{days<0?(bills?'Échue':'Expiré'):days===0?'Aujourd’hui':'Dans '+days+' j'}</span>}
        </div>
        <span className={'w-fit justify-self-end rounded-full px-2.5 py-1 text-xs font-medium @min-[890px]:justify-self-start '+tone}>
          {bills && d.status==='sent'?'Envoyée':label}
        </span>
        <div className="col-start-2 row-start-1 max-w-32 text-right [overflow-wrap:anywhere] text-sm font-bold tabular-nums @min-[890px]:col-auto @min-[890px]:row-auto">
          {formatCurrency(computeDocumentTotalTtc(d))}
          <span className="block text-xs font-normal text-muted-foreground">{d.globalDiscount>0?'Remise '+d.globalDiscount.toLocaleString('fr-FR',{maximumFractionDigits:2})+' %':<span className="@min-[890px]:hidden">TTC</span>}</span>
        </div>
        <div className="col-span-2 flex justify-end gap-1 border-t pt-2 @min-[890px]:col-auto @min-[890px]:justify-start @min-[890px]:border-0 @min-[890px]:pt-0">{actions(d)}</div>
      </article>
    })}
  </div>
}
