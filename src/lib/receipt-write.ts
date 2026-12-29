import type { Prisma } from '@prisma/client';
import {z} from 'zod';
import {methods,type Ledger} from './receipts';

export const receiptSchema=z.object({
  version:z.number().int().nonnegative(),
  rows:z.array(z.object({
    date:z.string().length(10),sales:z.number().int().nonnegative(),
    services:z.number().int().nonnegative(),method:z.enum(methods).optional()
  })).max(500)
});

export async function writeReceipts(tx:Prisma.TransactionClient,userId:string,id:string,
  {version,rows}:z.infer<typeof receiptSchema>){
    const saved=await tx.declarationReceipts.findUnique({where:{userId}});
    if((saved?.version??0)!==version)return 409;
    const entries={...((saved?.entries??{}) as Ledger),[id]:rows};
    if(!saved){
      const created=await tx.declarationReceipts.createMany({data:[{userId,entries}],skipDuplicates:true});
      return created.count?200:409;
    }
    const updated=await tx.declarationReceipts.updateMany({where:{userId,version},data:{entries,version:{increment:1}}});
    return updated.count?200:409;
}
