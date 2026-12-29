import { NextRequest } from 'next/server';
import { PDFDocument, StandardFonts, rgb, type PDFPage } from 'pdf-lib';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';
import { computeDocumentTotalTtc, currentRevenueYear, parseRevenueYear } from '@/lib/revenue';

const labels: Record<string,string> = {
  draft:'Brouillon', sent:'Envoyé', overdue:'En retard', cancelled:'Annulé', paid:'Payé',
  accepted:'Accepté', converted:'Converti', refused:'Refusé', supply:'Fournitures',
  labor:'Main-d’œuvre', service:'Prestation', travel:'Déplacement', discount:'Remise'
};
const date = (d: Date) => d.toISOString().slice(0,10).split('-').reverse().join('/');
const money = (c: number) => (c/100).toFixed(2).replace('.',',');
const decimal = (n: number) => String(n).replace('.',',');
const monthName = (m: number) => new Date(Date.UTC(2000,m-1,1)).toLocaleString('fr-FR',{month:'long',timeZone:'UTC'});
const clientName = (c: {company:string|null; name:string}) => [c.company,c.name].filter(Boolean).join(' · ');
const client = { select:{ name:true, company:true } } as const;
const fields = {
  number:true, issueDate:true, status:true, siteReference:true, globalDiscount:true, client,
  items:{ orderBy:{createdAt:'asc'}, select:{lineType:true,designation:true,description:true,quantity:true,unit:true,unitPrice:true,tvaRate:true} }
} as const;

async function report(userId:string, year:number, month:number) {
  const issueDate = {
    gte:new Date(Date.UTC(year,month ? month-1 : 0,1)),
    lt:new Date(Date.UTC(year,month || 12,1))
  };
  const where = { userId, issueDate, client:{userId} };
  const orderBy = [{issueDate:'asc' as const},{number:'asc' as const}];
  const [owner,invoices,quotes,credits] = await db.$transaction([
    db.user.findUniqueOrThrow({where:{id:userId},select:{companyName:true,name:true,siret:true}}),
    db.invoice.findMany({where,orderBy,select:{...fields,dueDate:true,devis:{select:{number:true}}}}),
    db.devis.findMany({where,orderBy,select:{...fields,validUntil:true,targetTotalTtc:true}}),
    db.creditNote.findMany({where:{userId,issueDate,invoice:{userId,client:{userId}}},orderBy,
      select:{number:true,issueDate:true,reason:true,amountHtCents:true,amountVatCents:true,amountTtcCents:true,invoice:{select:{number:true,client}}}})
  ]);
  const title = (month ? monthName(month)+' ' : '')+year;
  const company = [owner.companyName || owner.name,owner.siret].filter(Boolean).join(' · ');
  const generated = new Date().toLocaleString('fr-FR',{timeZone:'Europe/Paris'});
  const docs = [...invoices,...quotes].map(d=>{
    const invoice = 'dueDate' in d;
    const total = Math.round(computeDocumentTotalTtc(d)*100);
    const factor = 1-d.globalDiscount/100;
    const ht = Math.round(d.items.reduce((s,l)=>s+l.quantity*l.unitPrice,0)*factor*100);
    const target = 'targetTotalTtc' in d && d.targetTotalTtc != null;
    return {d,invoice,total,ht,target,who:clientName(d.client),kind:invoice?'Facture':'Devis',
      end:date(invoice?d.dueDate:d.validUntil),link:invoice?d.devis?.number || '':''};
  });
  const paid = docs.filter(x=>x.invoice && x.d.status==='paid');
  const unpaid = docs.filter(x=>x.invoice && ['sent','overdue'].includes(x.d.status));
  const sum = (xs:typeof docs) => xs.reduce((s,x)=>s+x.total,0);
  const summary:string[][] = [];
  const months = month?[month]:Array.from({length:12},(_,i)=>i+1);
  for(const m of months){
    const inMonth = (x:typeof docs[number]) => x.d.issueDate.getUTCMonth()===m-1;
    const p = paid.filter(inMonth);
    summary.push([monthName(m),String(p.length),money(sum(p)),money(sum(unpaid.filter(inMonth))),
      money(credits.filter(c=>c.issueDate.getUTCMonth()===m-1).reduce((s,c)=>s+c.amountTtcCents,0)),
      String(docs.filter(x=>!x.invoice && inMonth(x)).length)]);
  }
  summary.push(['Total',String(paid.length),money(sum(paid)),money(sum(unpaid)),
    money(credits.reduce((s,c)=>s+c.amountTtcCents,0)),String(quotes.length)]);
  return {title,company,generated,docs,summary,credits};
}
type Report = Awaited<ReturnType<typeof report>>;
const basis = 'Date d’émission · CA TTC des factures payées · Avoirs séparés, non déduits du CA';
const heads = ['Période','Factures payées','CA TTC','Impayés TTC','Avoirs TTC','Nb devis'];
function csv(r:Report) {
  const rows:string[][] = [['Compte rendu',r.title,r.company,r.generated],[basis],heads,...r.summary,[],
    ['Type','Numéro','Émission','Échéance / validité','Client','Chantier','Statut','Devis lié','Remise %','HT net','TVA','TTC final','Motif / facture liée']];
  for(const {kind,d,end,who,link,target,ht,total} of r.docs)
    rows.push([kind,d.number,date(d.issueDate),end,who,d.siteReference||'',labels[d.status]||d.status,link,decimal(d.globalDiscount),
      target?'':money(ht),target?'':money(total-ht),money(total),target?'Montant cible':'']);
  for(const c of r.credits) rows.push(['Avoir',c.number,date(c.issueDate),'',clientName(c.invoice.client),'','','','',
    money(c.amountHtCents),money(c.amountVatCents),money(c.amountTtcCents),c.invoice.number+' · '+c.reason]);
  rows.push([],['Type','Numéro','Client','Catégorie','Désignation','Description','Quantité','Unité','PU HT','TVA %','HT avant remise globale','TTC avant remise globale']);
  for(const {kind,d,who} of r.docs) for(const l of d.items){
    const raw = l.quantity*l.unitPrice;
    rows.push([kind,d.number,who,labels[l.lineType]||l.lineType,l.designation,l.description||'',decimal(l.quantity),l.unit,
      decimal(l.unitPrice),decimal(l.tvaRate),money(Math.round(raw*100)),money(Math.round(raw*(100+l.tvaRate)))]);
  }
  const cell = (s:string) => {
    const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(s) && !/^-?\d+(,\d+)?$/.test(s) ? "'"+s : s;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n');
}

async function pdf(r:Report) {
  const file = await PDFDocument.create();
  const regular = await file.embedFont(StandardFonts.Helvetica);
  const bold = await file.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const clean = (s:string) => Array.from(s.replace(/\s+/g,' '),ch=>supported.has(ch.codePointAt(0)!)?ch:'?').join('');
  const ink = rgb(.07,.17,.27), blue = rgb(.02,.36,.66), pale = rgb(.93,.96,.99);
  let page:PDFPage, y=0;
  function start(){
    page=file.addPage([595,842]);
    page.drawText('FACTURAPRO     /     COMPTE RENDU     /     '+clean(r.title.toUpperCase()),{x:32,y:802,size:11,font:bold,color:blue});
    page.drawText(clean(r.generated)+'     •     '+file.getPageCount(),{x:444,y:802,size:8,font:regular,color:ink});
    page.drawText(clean(basis),{x:32,y:22,size:8,font:regular,color:ink});
    y=775;
  }
  function line(text:string,heading=false,indent=0){
    const font=heading?bold:regular, size=heading?11:9;
    let rest=clean(text);
    while(rest){
      let n=Math.min(rest.length,130);
      while(n>1 && font.widthOfTextAtSize(rest.slice(0,n),size)>528-indent) n--;
      if(n<rest.length && rest.lastIndexOf(' ',n)>n/2) n=rest.lastIndexOf(' ',n);
      if(y<48) start();
      page.drawText(rest.slice(0,n),{x:32+indent,y,size,font,color:heading?blue:ink});
      rest=rest.slice(n).trimStart();
      y-=heading?18:13;
    }
  }
  start();
  line(r.company,true);
  line('Montants en euros par date d’émission. Pour les encaissements, utilisez l’export Urssaf et impôts.');
  y-=10;
  for(const [i,row] of [heads,...r.summary].entries()){
    const strong=i===0||row[0]==='Total';
    const font=strong?bold:regular;
    if(strong || i%2===0) page!.drawRectangle({x:30,y:y-5,width:535,height:18,color:strong?pale:rgb(.975,.983,.99)});
    row.forEach((v,j)=>page.drawText(clean(v),{x:j?[0,210,302,395,483,555][j]-font.widthOfTextAtSize(clean(v),9):36,y,size:9,font,color:strong?blue:ink}));
    y-=18;
  }
  y-=12;
  line('Détail des factures et devis',true);
  line('Lignes avant remise globale. Les devis, brouillons et annulations sont exclus du CA.');
  if(!r.docs.length) line('Aucune facture ni aucun devis sur cette période.');
  for(const {kind,d,end,who,link,target,ht,total,invoice} of r.docs){
    if(y<135) start();
    y-=10;
    line([kind+' '+d.number,labels[d.status]||d.status,date(d.issueDate),money(total)+' € TTC'].join('   /   '),true);
    line([who,d.siteReference,link && 'Devis '+link,(invoice?'Échéance ':'Validité ')+end].filter(Boolean).join(' · '));
    for(const l of d.items){
      if(y<85){start();line(kind+' '+d.number+' (suite)',true)}
      line((labels[l.lineType]||l.lineType)+'  |  '+l.designation,false,10);
      if(l.description) line(l.description,false,20);
      line(decimal(l.quantity)+' '+l.unit+' × '+decimal(l.unitPrice)+' € HT  |  TVA '+decimal(l.tvaRate)+' %  |  '+money(Math.round(l.quantity*l.unitPrice*(100+l.tvaRate)))+' € TTC',false,20);
    }
    line('Remise globale '+decimal(d.globalDiscount)+' %   /   '+(target?'Montant cible':money(ht)+' € HT  +  '+money(total-ht)+' € de TVA')+'   /   '+money(total)+' € TTC');
  }
  if(r.credits.length){
    y-=10;
    line('Avoirs émis sur la période',true);
    for(const c of r.credits){
      line([c.number,date(c.issueDate),c.invoice.number,clientName(c.invoice.client),c.reason].join(' · '));
      line(money(c.amountHtCents)+' € HT + '+money(c.amountVatCents)+' € de TVA / '+money(c.amountTtcCents)+' € TTC');
    }
  }
  return new Uint8Array(await file.save());
}

export async function GET(request:NextRequest){
  try{
    const user=await getCurrentUser();
    if(!user) return new Response('Non autorisé',{status:401});
    const p=request.nextUrl.searchParams;
    const format=p.get('format'), raw=p.get('month')??'0';
    let year:number;
    try{ year=parseRevenueYear(p.get('year'),currentRevenueYear()); }
    catch{ return new Response('Année invalide',{status:400}); }
    if(!/^(?:[0-9]|1[0-2])$/.test(raw) || (format!=='pdf' && format!=='csv'))
      return new Response('Période ou format invalide',{status:400});
    const data=await report(user.id,year,Number(raw));
    const filename='CR-'+year+(raw==='0'?'':'-'+raw.padStart(2,'0'))+'.'+format;
    return new Response(format==='pdf'?await pdf(data):csv(data),{headers:{
      'Content-Type':format==='pdf'?'application/pdf':'text/csv; charset=utf-8',
      'Content-Disposition':'attachment; filename="'+filename+'"',
      'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
    }});
  }catch{
    return new Response('Impossible de générer le compte rendu.',{status:500});
  }
}
