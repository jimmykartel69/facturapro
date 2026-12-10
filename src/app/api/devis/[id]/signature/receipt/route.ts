import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { db } from '@/lib/db';
export async function GET(_request:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const user=await getCurrentUser();
 if(!user)return new NextResponse(null,{status:401});
 const {id}=await params;
 const s=await db.devisSignature.findFirst({where:{devisId:id,devis:{userId:user.id},status:'signed'},select:{receiptPdf:true}});
 if(!s?.receiptPdf)return new NextResponse(null,{status:404});
 return new NextResponse(new Uint8Array(s.receiptPdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename=preuve-acceptation.pdf','Cache-Control':'private, no-store'}});
}
