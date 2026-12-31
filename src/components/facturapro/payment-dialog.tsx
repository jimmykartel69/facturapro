'use client';
import { receiptMethod } from '@/lib/document-payment';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogHeader} from '@/components/ui/dialog';
import {amount,net,euro,valid,methods,todayParis,type Entry} from '@/lib/receipts';
import type {Invoice} from '@/lib/types';
import {useAppStore} from '@/lib/store';

type Payments={version:number;rows:Entry[]};
const input='mt-1 h-10 w-full min-w-0 rounded-lg border bg-background px-2';
const cents=(s:string)=>!s.trim()?0:/^\d+([.,]\d{1,2})?$/.test(s.trim())?Math.round(Number(s.replace(',','.'))*100):NaN;

export function PaymentDialog({invoice,payments,close,saved}:{
  invoice:Invoice;payments:Payments;close:()=>void;saved:(p:Payments)=>void;
}){
  const paid=invoice.status==='paid';
  const ht=net(invoice);
  const [lines,setLines]=useState(()=>{
    const list=payments.rows.map(r=>({date:r.date,method:r.method||'',sales:euro(r.sales),services:euro(r.services)}));
    if(amount(payments.rows)<ht)list.push({date:'',method:receiptMethod(invoice.paymentMethod),sales:'',services:''});
    return list;
  });
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const rows=lines.map(r=>({date:r.date,method:r.method,sales:cents(r.sales),services:cents(r.services)}));
  const remaining=ht-amount(rows);
  const ready=valid(rows,ht)&&remaining===0&&rows.every(r=>!!r.method);
  const updateInvoice=useAppStore(s=>s.updateInvoice);
  function patch(index:number,fields:Partial<typeof lines[number]>){
    setError('');
    setLines(old=>old.map((r,j)=>index===j?{...r,...fields}:r));
  }
  async function submit(){
    if(!ready||busy)return;
    setBusy(true);setError('');
    try{
      const payload={version:payments.version,rows};
      if(paid){
        const res=await fetch('/api/dashboard/receipts',{method:'PUT',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...payload,id:invoice.id})});
        if(!res.ok)throw new Error(res.status===409?'Données modifiées ailleurs. Fermez puis rouvrez la facture.':'Enregistrement impossible.');
      }else{
        const message=await updateInvoice(invoice.id,{status:'paid',payments:payload});
        if(message)throw new Error(message);
      }
      saved({...payload,version:payments.version+1});
    }catch(e){setError(e instanceof Error?e.message:'Erreur réseau');setBusy(false)}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{paid?'Règlements':'Marquer payée'} · {invoice.number}</DialogTitle>
        <DialogDescription>Net HT après remise · {euro(ht)} €. Renseignez chaque encaissement réel, hors TVA. Les exports Urssaf et impôts reprendront ces données.</DialogDescription>
      </DialogHeader>
      <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
        {lines.map((r,i)=>{
          const available=ht-amount(rows.filter((_,j)=>j!==i));
          return <div key={i} className="space-y-3 rounded-xl border p-3">
            <div className="flex items-center justify-between"><strong>Règlement {i+1}</strong>
              {lines.length>1&&<Button variant="ghost" size="sm" onClick={()=>setLines(lines.filter((_,j)=>i!==j))}>Retirer</Button>}
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="min-w-0">Date d’encaissement
                <input type="date" className={input} max={todayParis()} value={r.date} onChange={e=>patch(i,{date:e.target.value})}/>
              </label>
              <label className="min-w-0">Mode de règlement
                <select className={input} value={r.method} onChange={e=>patch(i,{method:e.target.value})}>
                  <option value="">Choisir le mode</option>{methods.map(m=><option key={m}>{m}</option>)}
                </select>
              </label>
              <label>Prestations BIC HT (€)<input className={input} inputMode="decimal" placeholder="0,00" value={r.services} onChange={e=>patch(i,{services:e.target.value})}/></label>
              <label>Ventes HT (€)<input className={input} inputMode="decimal" placeholder="0,00" value={r.sales} onChange={e=>patch(i,{sales:e.target.value})}/></label>
            </div>
            {available>0&&Number.isFinite(available)&&<div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={()=>patch(i,{services:euro(available),sales:'0'})}>{euro(available)} € en prestations</Button>
              <Button variant="outline" size="sm" onClick={()=>patch(i,{sales:euro(available),services:'0'})}>{euro(available)} € en ventes</Button>
            </div>}
          </div>
        })}
        {ht>0&&<Button variant="outline" onClick={()=>setLines([...lines,{date:'',method:'',sales:'',services:''}])}>+ Règlement</Button>}
        <p role="status" className="rounded-lg bg-muted p-3">{!Number.isFinite(remaining)?'Vérifiez les montants.':remaining!==0?
          (remaining>0?'Reste à répartir · ':'Excédent · ')+euro(Math.abs(remaining))+' € HT':ready?'Total vérifié · '+euro(ht)+' € HT':'Vérifiez les dates, les modes et les montants.'}</p>
        {error&&<p role="alert" className="text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close}>Annuler</Button>
          <Button disabled={!ready||busy} onClick={submit}>{busy?'Enregistrement…':paid?'Enregistrer':'Confirmer le paiement'}</Button>
        </div>
      </fieldset>
    </DialogContent>
  </Dialog>
}
