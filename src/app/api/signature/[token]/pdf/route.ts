import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { validToken, sha256, signatureAvailable } from '@/lib/quote-signature';
export async function GET(_request:NextRequest,{params}:{params:Promise<{token:string}>}) {
 const {token}=await params;
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
 if(!validToken(token))return new NextResponse(null,{status:404,headers});
 const s=await db.devisSignature.findUnique({where:{tokenHash:sha256(token)},select:{status:true,expiresAt:true,attempts:true,documentPdf:true}});
 if(!s || (s.status!=='signed' && !signatureAvailable(s.status,s.expiresAt,s.attempts)) || !s.documentPdf)return new NextResponse(null,{status:404,headers});
 return new NextResponse(new Uint8Array(s.documentPdf),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'inline; filename=devis-original.pdf','X-Content-Type-Options':'nosniff'}});
}
