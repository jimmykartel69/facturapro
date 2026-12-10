import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { db } from '@/lib/db';
import { generateDevisPDF } from '@/lib/pdf';
import { createSignatureCredentials, expiryForQuote, sha256 } from '@/lib/quote-signature';

const noStore = { 'Cache-Control': 'private, no-store' };
const summary = { status: true, expiresAt: true, attempts: true, signedAt: true, signerName: true, signerRole: true } as const;

export async function GET(_request: NextRequest, { params }: { params: Promise<{id:string}> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({error:'Non autorisé'}, {status:401});
  const {id} = await params;
  const quote = await db.devis.findFirst({where:{id,userId:user.id},select:{signature:{select:summary}}});
  if (!quote) return NextResponse.json({error:'Devis introuvable'},{status:404});
  return NextResponse.json({signature:quote.signature},{headers:noStore});
}

export async function POST(request: NextRequest, { params }: { params: Promise<{id:string}> }) {
  const user = await getCurrentUser(true);
  if (!user) return NextResponse.json({error:'Non autorisé'}, {status:401});
  const {id} = await params;
  try {
    const quote = await db.devis.findFirst({where:{id,userId:user.id},include:{client:true,items:{orderBy:{createdAt:'asc'}},signature:{select:{status:true}}}});
    if (!quote) return NextResponse.json({error:'Devis introuvable'},{status:404});
    if (quote.status !== 'sent' || quote.signatureLocked || quote.signature?.status === 'signed')
      return NextResponse.json({error:'Le devis doit être envoyé et aucune demande de signature ne doit être active.'},{status:409});
    const expiresAt = expiryForQuote(quote.validUntil);
    if (expiresAt <= new Date()) return NextResponse.json({error:'Devis expiré'},{status:409});
    const pdf = await generateDevisPDF(quote,user);
    const cgv = await db.cgvSnapshot.findFirst({where:{userId:user.id,documentType:'devis',documentId:id},select:{version:true,content:true}});
    if (pdf.length > 10 * 1024 * 1024) return NextResponse.json({error:'PDF trop volumineux'},{status:413});
    const {token,code,tokenHash,codeHash} = createSignatureCredentials();
    const data = {tokenHash,codeHash,expiresAt,documentPdf:new Uint8Array(pdf),documentHash:sha256(pdf),documentNumber:quote.number,companyName:user.companyName || [user.firstName,user.name].filter(Boolean).join(' '),cgvVersion:cgv?.version ?? null,cgvContent:cgv?.content ?? null,status:'pending',attempts:0,createdAt:new Date(),signedAt:null,signerName:null,signerRole:null,userAgent:null,receiptPdf:null};
    await db.$transaction(async tx => {
      const locked = await tx.devis.updateMany({where:{id,userId:user.id,status:'sent',signatureLocked:false,updatedAt:quote.updatedAt},data:{signatureLocked:true}});
      if (locked.count !== 1) throw Error('QUOTE_CHANGED');
      await tx.devisSignature.upsert({where:{devisId:id},create:{...data,devisId:id},update:data});
    });
    const origin = process.env.VERCEL_ENV === 'production' ? 'https://facturapro-vercel.vercel.app' : request.nextUrl.origin;
    return NextResponse.json({url:origin+'/signature/'+token,code,expiresAt},{headers:noStore,status:201});
  } catch (e) {
    if (e instanceof Error && e.message==='QUOTE_CHANGED') return NextResponse.json({error:'Devis modifié entre-temps. Actualisez.'},{status:409});
    return NextResponse.json({error:'Impossible de préparer la signature.'},{status:500});
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{id:string}> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({error:'Non autorisé'},{status:401});
  const {id}=await params;
  try {
    await db.$transaction(async tx=>{
      const quote=await tx.devis.updateMany({where:{id,userId:user.id,status:'sent',signatureLocked:true},data:{signatureLocked:false}});
      if(quote.count!==1) throw Error('LOCKED');
      const sig=await tx.devisSignature.updateMany({where:{devisId:id,status:'pending'},data:{status:'revoked'}});
      if(sig.count!==1) throw Error('LOCKED');
    });
    return NextResponse.json({success:true},{headers:noStore});
  } catch {return NextResponse.json({error:'Impossible de révoquer cette demande.'},{status:409});}
}
