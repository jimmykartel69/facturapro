import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';
import { net,valid, type Ledger, type Source } from '@/lib/receipts';
import { receiptSchema,writeReceipts } from '@/lib/receipt-write';
import { z } from 'zod';

const select = {
  id:true,number:true,issueDate:true,globalDiscount:true,status:true,
  items:{select:{quantity:true,unitPrice:true,tvaRate:true}},
  client:{select:{name:true,company:true}}
} as const;
const scope=(userId:string)=>({userId,client:{userId},status:{in:['sent','paid','overdue']}});
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(){
  const user=await getCurrentUser();
  if(!user)return reply({},401);
  const userId=user.id;
  const [owner,bills,credits,saved]=await db.$transaction([
    db.user.findUniqueOrThrow({where:{id:userId},select:{companyName:true,name:true,siret:true}}),
    db.invoice.findMany({where:scope(userId),select,orderBy:{issueDate:'desc'}}),
    db.creditNote.findMany({where:{userId,invoice:{userId}},select:{number:true,invoice:{select:{number:true}},issueDate:true,amountHtCents:true}}),
    db.declarationReceipts.findUnique({where:{userId}})
  ]);
  const data:Source={
    owner:[owner.companyName||owner.name,owner.siret].filter(Boolean).join(' · '),
    bills:bills.map(d=>({id:d.id,number:d.number,issued:d.issueDate.toISOString().slice(0,10),client:d.client.company||d.client.name,
      ht:net(d),vat:d.items.some(l=>l.tvaRate!==0),paid:d.status==='paid'})),
    credits:credits.map(c=>({number:c.number,invoice:c.invoice.number,date:c.issueDate.toISOString().slice(0,10),ht:c.amountHtCents})),
    entries:(saved?.entries??{}) as Ledger,version:saved?.version??0
  };
  return reply(data);
}

const schema=receiptSchema.extend({id:z.string().min(1).max(100)});
export async function PUT(req:Request){
  const user=await getCurrentUser();
  if(!user)return reply({},401);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return reply({},415);
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return reply({},400);
  const {version,id,rows}=parsed.data;
  const userId=user.id;
  const ok=await db.$transaction(async tx=>{
    const bill=await tx.invoice.findFirst({where:{...scope(userId),id},select});
    if(!bill || !valid(rows,net(bill)))return 400;
    return writeReceipts(tx,userId,id,{version,rows});
  });
  return reply(ok===200?{version:version+1}:{},ok);
}
