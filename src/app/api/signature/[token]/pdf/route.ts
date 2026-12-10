import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { validToken, sha256, signatureReadable } from '@/lib/quote-signature';
import { makeAcceptedQuotePdf } from '@/lib/quote-signed-pdf';
export async function GET(request:NextRequest,{params}:{params:Promise<{token:string}>}) {
 const {token}=await params;
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
 if(!validToken(token))return new NextResponse(null,{status:404,headers});
 const s=await db.devisSignature.findUnique({where:{tokenHash:sha256(token)},select:{id:true,documentHash:true,signerName:true,status:true,expiresAt:true,attempts:true,signedAt:true,documentPdf:true}});
 if(!s || !signatureReadable(s.status,s.expiresAt,s.attempts,s.signedAt) || !s.documentPdf)return new NextResponse(null,{status:404,headers});
 const accepted=s.status==='signed'&&request.nextUrl.searchParams.get('original')!=='1';
 try{
  const pdf=accepted?await makeAcceptedQuotePdf(s.documentPdf,s):s.documentPdf;
  return new NextResponse(new Uint8Array(pdf),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':accepted?'inline; filename=devis-accepte.pdf':'inline; filename=devis-original.pdf','X-Content-Type-Options':'nosniff'}});
 }catch{return NextResponse.json({error:'Impossible de générer la copie acceptée. Le PDF original reste accessible.'},{status:500,headers});}
}
