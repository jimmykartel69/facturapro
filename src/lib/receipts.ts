export const methods=['Virement','Espèces','Chèque','Carte bancaire','Autre'] as const;
export function net(d:{items:{quantity:number;unitPrice:number}[];globalDiscount:number}){
  const gross=d.items.reduce((s,l)=>s+l.quantity*l.unitPrice,0);
  return Math.max(0,Math.round(gross*(100-Math.max(0,Math.min(100,d.globalDiscount)))));
}
export type Entry = { method?:string; date:string; sales:number; services:number };
export type Ledger = Record<string,Entry[]>;
export type Bill = { id:string; number:string; client:string; issued:string; ht:number; paid:boolean; vat:boolean };
export type Source = {
  owner:string; bills:Bill[]; entries:Ledger; version:number;
  credits:{number:string;invoice:string;date:string;ht:number}[];
};

export function todayParis(){
  return new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
}
export function amount(rows:Entry[]){
  return rows.reduce((a,r)=>a+r.sales+r.services,0);
}
export function valid(rows:Entry[],limit:number){
  const today=todayParis();
  return rows.every(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date>='1900-01-01' && r.date<=today &&
    Number.isFinite(Date.parse(r.date)) && new Date(r.date).toISOString().slice(0,10)===r.date &&
    [r.sales,r.services].every(n=>Number.isSafeInteger(n)&&n>=0) && r.sales+r.services>0)
    && amount(rows)<=limit;
}

export function prepare(source:Source,year:number,start:number,length:number){
  const inside=(date:string)=>Number(date.slice(0,4))===year && Number(date.slice(5,7))>=start && Number(date.slice(5,7))<start+length;
  const warnings:string[]=[];
  const rows:(Entry & {number:string;client:string})[]=[];
  for(const bill of source.bills){
    const entries=source.entries[bill.id]??[];
    if(!valid(entries,bill.ht)){
      warnings.push(bill.number+' · saisie incohérente exclue');
      continue;
    }
    if(bill.paid && amount(entries)<bill.ht) warnings.push(bill.number+' · règlement incomplet ou non daté');
    if(!bill.paid && entries.length) warnings.push(bill.number+' · encaissement sur facture encore ouverte');
    for(const entry of entries) if(inside(entry.date)) rows.push({...entry,number:bill.number,client:bill.client});
  }
  const ids=new Set(source.bills.map(b=>b.id));
  if(Object.keys(source.entries).some(k=>!ids.has(k)&&source.entries[k]?.length))
    warnings.push('Encaissement lié à une facture supprimée ou annulée, exclu du calcul.');
  const credits=source.credits.filter(c=>inside(c.date)||rows.some(r=>r.number===c.invoice));
  if(credits.length) warnings.push('Avoirs à vérifier séparément, sans déduction automatique.');
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.number.localeCompare(b.number));
  const sales=rows.reduce((n,r)=>n+r.sales,0);
  return {rows,credits,warnings,sales,services:amount(rows)-sales,total:amount(rows)};
}

export const euro=(n:number)=>(n/100).toFixed(2).replace('.',',');
export const fr=(date:string)=>date.split('-').reverse().join('/');
export function reportLines(source:Source,result:ReturnType<typeof prepare>,title:string){
  return [
    [title],[source.owner],['Aide à la déclaration micro-BIC · montants en euros HT · '+fr(todayParis())],
    ['Encaissements saisis uniquement. Vérifier les acomptes, remboursements et recettes hors FacturaPro.'],
    ['Ventes HT','Prestations BIC HT','Total HT saisi'],
    [euro(result.sales),euro(result.services),euro(result.total)],
    ...result.warnings.map(w=>['À contrôler',w]),
    ['Date de règlement','Facture','Client','Mode','Ventes HT','Services BIC HT','Total HT'],
    ...result.rows.map(r=>[fr(r.date),r.number,r.client,r.method||'Non renseigné',euro(r.sales),euro(r.services),euro(r.sales+r.services)]),
    ...result.credits.map(c=>['Avoir non déduit',c.number,c.invoice,fr(c.date),euro(c.ht)]),
    ['Document de travail · aucune transmission aux administrations.']
  ];
}
export function csv(lines:string[][]){
  const cell=(s:string)=>'"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  return '\uFEFF'+lines.map(row=>row.map(cell).join(';')).join('\r\n');
}
