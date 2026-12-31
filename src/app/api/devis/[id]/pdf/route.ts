import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { db } from '@/lib/db';
import { generateDevisPDF } from '@/lib/pdf';
import { makeAcceptedQuotePdf } from '@/lib/quote-signed-pdf';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser(true);
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { id } = await params;
    const devis = await db.devis.findFirst({
      where: { id, userId: user.id },
      include: {
        client: true,
        items: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!devis) {
      return NextResponse.json({ error: 'Devis non trouvé' }, { status: 404 });
    }

    const frozen = devis.signatureLocked ? await db.devisSignature.findFirst({where:{devisId:id,status:{in:['pending','signed']}},select:{id:true,documentPdf:true,documentHash:true,status:true,signerName:true,signedAt:true}}) : null;
    if (devis.signatureLocked && !frozen) return NextResponse.json({error:'PDF archivé indisponible'},{status:409});
    const accepted = frozen?.status === 'signed' && request.nextUrl.searchParams.get('original') !== '1';
    const pdfBuffer = frozen
      ? accepted ? await makeAcceptedQuotePdf(frozen.documentPdf, frozen) : Buffer.from(frozen.documentPdf)
      : await generateDevisPDF(devis, user);

    // Identify saved draft revisions even when several downloads coexist.
    const suffix = accepted ? '-accepte'
      : !frozen && devis.status === 'draft' ? `-brouillon-${devis.updatedAt.getTime()}` : '';

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="devis-${devis.number}${suffix}.pdf"`,
        'Content-Length': String(pdfBuffer.length),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('Devis PDF error:', error);
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
