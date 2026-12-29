'use client';
import {useState} from 'react';
import {Landmark,Download,ChevronDown} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {methods,amount,csv,euro,fr,prepare,reportLines,todayParis,valid,type Source,type Entry} from '@/lib/receipts';

const control='h-10 w-full min-w-0 rounded-lg border bg-background px-2 text-sm';
const url='/api/dashboard/receipts';
const monthNames=Array.from({length:12},(_,i)=>new Date(2020,i,1).toLocaleString('fr-FR',{month:'long'}));
type Line={method?:string;date:string;sales:string;services:string};
const cents=(s:string)=> !s.trim()?0:/^\d+([.,]\d{1,2})?$/.test(s.trim())?Math.round(Number(s.replace(',','.'))*100):NaN;

export function Receipts(){
  const today=todayParis();
  const current=Number(today.slice(0,4));
  const [year,setYear]=useState(current);
  const [period,setPeriod]=useState(0);
  const [data,setData]=useState<Source|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [open,setOpen]=useState(false);
  const [id,setId]=useState('');
  const [lines,setLines]=useState<Line[]>([]);
  const [changed,setChanged]=useState(false);
  const [message,setMessage]=useState('');
  async function load(){
    setBusy(true);setError('');setMessage('');
    try{
      const response=await fetch(url,{cache:'no-store'});
      if(!response.ok)throw new Error();
      const next:Source=await response.json();
      setData(next);setId('');setLines([]);setChanged(false);
    }catch{setError('Chargement impossible. Actualisez les données avant tout export.')}
    finally{setBusy(false)}
  }
  const bill=data?.bills.find(d=>d.id===id);
  function choose(key:string){
    setId(key);setChanged(false);setMessage('');setError('');
    const saved=data?.entries[key]??[];
    setLines(saved.length?saved.map(r=>({date:r.date,method:r.method,sales:euro(r.sales),services:euro(r.services)})):
      [{date:'',sales:'',services:''}]);
  }
  function edit(next:Line[]){
    setLines(next);setChanged(true);setError('');setMessage('');
  }
  const entries:Entry[]=lines.map(r=>({date:r.date,method:r.method,sales:cents(r.sales),services:cents(r.services)}));
  const correct=bill && valid(entries,bill.ht);
  async function save(){
    if(!data||!bill||!correct)return;
    if(!entries.length && !window.confirm('Retirer les encaissements saisis pour cette facture du suivi déclaratif ?'))return;
    setBusy(true);setError('');
    try{
      const res=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,rows:entries,version:data.version})});
      if(res.status===409){setError('Données modifiées ailleurs. Notez votre saisie, annulez et actualisez.');return}
      if(!res.ok)throw new Error();
      const {version}=await res.json();
      setData({...data,version,entries:{...data.entries,[id]:entries}});
      setChanged(false);setMessage('Suivi enregistré pour '+bill.number);
    }catch{setError('Échec de l’enregistrement. Vérifiez les montants et la connexion.')}
    finally{setBusy(false)}
  }
  const start=period>12?(period-13)*3+1:period||1;
  const title=period?'Urssaf · '+(period>12?'T'+(period-12):monthNames[period-1])+' '+year:'Impôts · 2042-C-PRO · '+year;
  const result=data&&prepare(data,year,start,period>12?3:period?1:12);
  async function download(format:'pdf'|'csv'){
    if(!data||!result||changed)return;
    setBusy(true);setError('');
    try{
      const rows=reportLines(data,result,title);
      const blob=format==='pdf'?new Blob([await (await import('@/lib/receipts-pdf')).makePdf(rows)],{type:'application/pdf'}):new Blob([csv(rows)],{type:'text/csv;charset=utf-8'});
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download=(period?'Urssaf':'2042-C-PRO')+'-'+year+(period>12?'-T'+(period-12):period?'-'+String(period).padStart(2,'0'):'')+(result.warnings.length?'-a-verifier':'')+'.'+format;
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }catch{setError('Export impossible. Réessayez ou choisissez l’autre format.')}
    finally{setBusy(false)}
  }
  const earliest=Math.min(current-4,...(data?.bills.map(b=>Number(b.issued.slice(0,4)))??[]),...Object.values(data?.entries??{}).flat().map(r=>Number(r.date.slice(0,4))));
  return <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
    <button className="flex w-full cursor-pointer items-center gap-3 text-left" aria-expanded={open}
      onClick={()=>{if(!open&&!busy&&!changed)void load();setOpen(!open)}}>
      <span className="rounded-xl bg-sky-50 p-2 text-primary"><Landmark size={21}/></span>
      <span className="flex-1"><strong>Urssaf et impôts</strong>
        <span className="block text-xs text-muted-foreground">{changed?'Saisie non enregistrée':'Encaissements HT · Mois, trimestre ou année · PDF et CSV'}</span>
      </span><ChevronDown className={open?'rotate-180':''}/>
    </button>
    {open && <div className="mt-4 space-y-4 border-t pt-4 text-sm">
      {busy && <p role="status">Traitement en cours…</p>}
      {error && <p className="text-red-700" role="alert">{error}</p>}
      {!data && !busy && <Button onClick={load}>Réessayer</Button>}
      {data && result && <>
        <div className="flex flex-wrap items-end gap-3">
          <label>Année<select className={control} value={year} onChange={e=>setYear(+e.target.value)}>
            {Array.from({length:current-earliest+1},(_,i)=><option key={i}>{current-i}</option>)}
          </select></label>
          <label className="min-w-0 flex-[1_1_230px]">Déclaration<select className={control} value={period} onChange={e=>setPeriod(+e.target.value)}>
            <option value={0}>Impôts · Année · 2042-C-PRO</option>
            {[1,2,3,4].map(q=><option key={q} value={12+q}>Urssaf · Trimestre {q}</option>)}
            {monthNames.map((m,i)=><option key={m} value={i+1}>Urssaf · {m}</option>)}
          </select></label>
          <Button variant="outline" disabled={busy||changed} onClick={load}>Actualiser</Button>
          {(['pdf','csv'] as const).map(f=><Button key={f} disabled={busy||changed||!!error} onClick={()=>download(f)}><Download/>{f.toUpperCase()}</Button>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[['Total HT saisi',result.total],['Ventes HT',result.sales],['Prestations BIC HT',result.services]].map(([label,n],i)=>
            <div key={label} className={'rounded-xl p-4 '+(i?'bg-muted/50':'bg-gradient-to-br from-blue-950 to-sky-700 text-white')}>{label}
              <strong className="block text-xl">{euro(Number(n))} €</strong></div>)}
        </div>
        <p>{title} · {result.rows.length} règlement(s) saisi(s) sur la période. Vérifiez les acomptes, remboursements et recettes hors FacturaPro. Aucune transmission automatique.</p>
        {!!result.warnings.length && <details className="rounded-lg bg-amber-50 p-3 text-amber-950">
          <summary className="cursor-pointer font-semibold">Total provisoire · {result.warnings.length} point(s) à vérifier, toutes dates confondues</summary>
          {result.warnings.map((w,i)=><p key={i}>{w}</p>)}
        </details>}
        <div className="space-y-3 rounded-xl border p-3">
          <h4 className="font-semibold">Saisir ou corriger les encaissements</h4>
          <p className="text-xs text-muted-foreground">Toutes les années sont proposées. Utilisez la date réelle de chaque règlement et répartissez le HT selon votre activité déclarée. Cette saisie ne modifie pas les factures.</p>
          <select aria-label="Facture à renseigner" className={control} value={id} disabled={busy||changed} onChange={e=>choose(e.target.value)}>
            <option value="">Choisir une facture</option>
            {data.bills.map(b=><option key={b.id} value={b.id}>{b.number} · {b.client} · {euro(b.ht)} € HT · {amount(data.entries[b.id]??[])===b.ht?'Saisi':b.paid?'Payée à renseigner':'Ouverte'}</option>)}
          </select>
          {bill && <>
            <p>Émission le {fr(bill.issued)} · {euro(bill.ht)} € HT {bill.vat?'· Exclure la TVA':''}</p>
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              {lines.map((r,i)=><div key={i} className="grid min-w-0 items-end gap-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                {(['date','sales','services'] as const).map(k=><label key={k} className="min-w-0">{k==='date'?'Date d’encaissement':k==='sales'?'Ventes HT (€)':'Prestations BIC HT (€)'}
                  <input className={control} type={k==='date'?'date':'text'} max={k==='date'?today:undefined} inputMode={k==='date'?undefined:'decimal'} placeholder="0,00" value={r[k]}
                    onChange={e=>edit(lines.map((x,j)=>i===j?{...x,[k]:e.target.value}:x))}/>
                </label>)}
                <label className="min-w-0">Mode de règlement
                  <select className={control} value={r.method||''} onChange={e=>edit(lines.map((x,j)=>i===j?{...x,method:e.target.value||undefined}:x))}>
                    <option value="">Non renseigné</option>
                    {methods.map(m=><option key={m}>{m}</option>)}
                  </select>
                </label>
                <Button variant="ghost" onClick={()=>edit(lines.filter((_,j)=>i!==j))}>Retirer</Button>
              </div>)}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={()=>edit([...lines,{date:'',sales:'',services:''}])}>+ Règlement</Button>
                {lines.length===1 && <Button variant="outline" onClick={()=>edit([{...lines[0],sales:'0',services:euro(bill.ht)}])}>Tout en prestations</Button>}
                {changed && <Button variant="ghost" onClick={()=>choose(id)}>Annuler</Button>}
                <Button disabled={!changed||!correct||busy} onClick={save}>Enregistrer</Button>
              </div>
            </fieldset>
            {changed && !correct && <p role="alert">Vérifiez les dates et les montants positifs. Le cumul ne doit pas dépasser le HT facturé.</p>}
            {correct && <p>Reste à renseigner sur cette facture · {euro(bill.ht-amount(entries))} € HT</p>}
            <p role="status">{message}</p>
          </>}
        </div>
      </>}
    </div>}
  </section>
}
