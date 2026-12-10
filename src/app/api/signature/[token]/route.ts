import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { validToken, verifyCode, sha256, signatureAvailable, signatureReadable, MAX_ATTEMPTS } from '@/lib/quote-signature';
import { makeSignatureReceipt } from '@/lib/quote-signature-receipt';
const headers = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const unavailable=()=>NextResponse.json({error:'Lien indisponible, expiré ou révoqué.'},{status:404,headers});
export async function GET(_request:NextRequest,{params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  if(!validToken(token)) return unavailable();
  const sig=await db.devisSignature.findUnique({where:{tokenHash:sha256(token)},select:{status:true,expiresAt:true,attempts:true,documentNumber:true,companyName:true,cgvVersion:true,signedAt:true,signerName:true}});
  if(!sig || !signatureReadable(sig.status,sig.expiresAt,sig.attempts,sig.signedAt)) return unavailable();
  return NextResponse.json({number:sig.documentNumber,company:sig.companyName,hasCgv:!!sig.cgvVersion,expiresAt:sig.expiresAt,signed:sig.status==='signed',signedAt:sig.signedAt,signerName:sig.signerName},{headers});
}
export async function POST(request:NextRequest,{params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  if(!validToken(token)) return unavailable();
  // Same-origin requests only; do not allow a third-party form to sign.
  if(request.headers.get('origin')!==request.nextUrl.origin) return NextResponse.json({error:'Origine non autorisée'},{status:403,headers});
  let body:unknown;
  try {const raw=await request.text();if(raw.length>4096)throw Error();body=JSON.parse(raw);}catch{return NextResponse.json({error:'Données invalides'},{status:400,headers});}
  if(!body || typeof body!=='object')return NextResponse.json({error:'Données invalides'},{status:400,headers});
  const b=body as Record<string,unknown>;
  const name=typeof b.name==='string'?b.name.trim():'',role=typeof b.role==='string'?b.role.trim():'';
  const code=typeof b.code==='string'?b.code:'';
  if(name.length<2||name.length>120||role.length>120||b.accept!==true||!/^\d{8}$/.test(code)||/[\x00-\x1f\x7f]/.test(name+role))return NextResponse.json({error:'Nom, accord et code à 8 chiffres requis.'},{status:400,headers});
  const sig=await db.devisSignature.findUnique({where:{tokenHash:sha256(token)},select:{id:true,devisId:true,codeHash:true,status:true,expiresAt:true,attempts:true,documentNumber:true,companyName:true,documentHash:true,cgvVersion:true}});
  if(!sig || !signatureAvailable(sig.status,sig.expiresAt,sig.attempts))return unavailable();
  if(!verifyCode(token,code,sig.codeHash)){
    await db.devisSignature.updateMany({where:{id:sig.id,tokenHash:sha256(token),status:'pending',attempts:{lt:MAX_ATTEMPTS},expiresAt:{gt:new Date()}},data:{attempts:{increment:1}}});
    return NextResponse.json({error:'Code incorrect. Le lien est bloqué après cinq erreurs.'},{status:400,headers});
  }
  const signedAt=new Date();
  const receipt=await makeSignatureReceipt({...sig,signedAt,signerName:name,signerRole:role});
  try {
    await db.$transaction(async tx=>{
      const quote=await tx.devis.updateMany({where:{id:sig.devisId,signatureLocked:true,status:'sent'},data:{status:'accepted'}});
      if(quote.count!==1)throw Error('LOCKED');
      const updated=await tx.devisSignature.updateMany({where:{id:sig.id,tokenHash:sha256(token),status:'pending',expiresAt:{gt:signedAt},attempts:{lt:MAX_ATTEMPTS}},data:{status:'signed',signedAt,signerName:name,signerRole:role,userAgent:request.headers.get('user-agent')?.slice(0,500)??null,receiptPdf:new Uint8Array(receipt)}});
      if(updated.count!==1)throw Error('LOCKED');
    });
    return NextResponse.json({success:true},{headers});
  } catch {return NextResponse.json({error:'Cette demande ne peut plus être acceptée. Actualisez.'},{status:409,headers});}
}
