import { siteReferenceSchema } from '@/lib/site-reference';
import { isDocumentPayment } from '@/lib/document-payment';
import {receiptSchema,writeReceipts} from '@/lib/receipt-write';
import {net,valid,amount,type Ledger} from '@/lib/receipts';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { getCurrentUser } from '@/lib/session';
import { db } from '@/lib/db';
import { isBillingLineType, validLinePrice, validBillingBalance } from '@/lib/billing-input';
import { canEditInvoiceDocument, isAllowedInvoiceTransition } from '@/lib/invoice-guards';
import { makeInvoiceSnapshot } from '@/lib/invoice-archive';
async function generateInvoicePDF(...args: Parameters<typeof import('@/lib/pdf')['generateInvoicePDF']>) {
  const pdf = await import('@/lib/pdf');
  return pdf.generateInvoicePDF(...args);
}

const ALLOWED_INVOICE_STATUSES = ['draft', 'sent', 'paid', 'overdue', 'cancelled'] as const;
type InvoiceStatus = (typeof ALLOWED_INVOICE_STATUSES)[number];

type JsonRecord = Record<string, unknown>;

interface InvoiceItemInput {
  lineType: string;
  designation: string;
  description?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  tvaRate?: number;
}

function isInvoiceStatus(value: string): value is InvoiceStatus {
  return ALLOWED_INVOICE_STATUSES.includes(value as InvoiceStatus);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseDate(value: unknown, label: string): { value?: Date; error?: string } {
  if (value == null) {
    return { error: `${label} manquante` };
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    return { error: `${label} invalide` };
  }
  return { value: date };
}

function parseInvoiceItem(raw: unknown, index: number): { value?: InvoiceItemInput; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { error: `Article #${index + 1}: format invalide` };
  }

  const item = raw as JsonRecord;
  const lineType = item.lineType ?? 'service';
  const designation = String(item.designation ?? '').trim();
  const description = item.description == null ? undefined : String(item.description).trim();
  const quantity = Number(item.quantity);
  const unitPrice = Number(item.unitPrice);
  const unit = item.unit == null ? 'unité' : String(item.unit).trim();
  const tvaRate = item.tvaRate == null ? 20 : Number(item.tvaRate);

  if (!designation) {
    return { error: `Article #${index + 1}: désignation requise` };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { error: `Article #${index + 1}: quantité invalide` };
  }
  if (!isBillingLineType(lineType) || !validLinePrice(lineType, round2(unitPrice)) || !validLinePrice(lineType, unitPrice)) {
    return { error: `Article #${index + 1}: prix unitaire invalide` };
  }
  if (!Number.isFinite(tvaRate) || tvaRate < 0 || tvaRate > 100) {
    return { error: `Article #${index + 1}: taux TVA invalide` };
  }

  return {
    value: {
      lineType,
      designation,
      description: description || undefined,
      quantity: round2(quantity),
      unit: unit || 'unité',
      unitPrice: round2(unitPrice),
      tvaRate: round2(tvaRate),
    },
  };
}

async function getOwnedInvoice(userId: string, invoiceId: string) {
  return db.invoice.findFirst({
    where: { id: invoiceId, userId },
    include: {
      client: true,
      items: { orderBy: { createdAt: 'asc' } },
      devis: { select: { id: true, number: true, status: true, clientId: true } },
      archive: { select: { sha256: true, archivedAt: true } },
    },
  });
}

function parseBodyAsRecord(payload: unknown): JsonRecord | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  return payload as JsonRecord;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'ID de facture invalide' }, { status: 400 });
    }

    const invoice = await getOwnedInvoice(user.id, id);
    if (!invoice) {
      return NextResponse.json({ error: 'Facture non trouvée' }, { status: 404 });
    }

    const saved=await db.declarationReceipts.findUnique({where:{userId:user.id}});
    const payments={version:saved?.version??0,rows:(saved?.entries as Ledger|undefined)?.[id]??[]};
    return NextResponse.json({ invoice, payments },{headers:{'Cache-Control':'private, no-store'}});
  } catch (error) {
    console.error('Invoice GET error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser(true);
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'ID de facture invalide' }, { status: 400 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: 'Payload JSON invalide' }, { status: 400 });
    }

    const body = parseBodyAsRecord(rawBody);
    if (!body) {
      return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 });
    }

    const site = siteReferenceSchema.safeParse(body.siteReference);
    if (!site.success) {
      return NextResponse.json({ error: 'Référence du chantier invalide (120 caractères maximum).' }, { status: 400 });
    }
    const requestedMethod = body.paymentMethod;
    if (requestedMethod !== undefined && !isDocumentPayment(requestedMethod)) {
      return NextResponse.json({ error: 'Choisissez Virement bancaire ou Espèces.' }, { status: 400 });
    }
    const existing = await db.invoice.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        status: true,
        clientId: true,
        devisId: true,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Facture non trouvée' }, { status: 404 });
    }

    const hasClientId = body.clientId !== undefined;
    const hasStatus = body.status !== undefined;
    const hasDueDate = body.dueDate !== undefined;
    const hasNotes = body.notes !== undefined;
    const hasGlobalDiscount = body.globalDiscount !== undefined;
    const hasItems = body.items !== undefined;

    if (!hasClientId && !hasStatus && !hasDueDate && !hasNotes && !hasGlobalDiscount && !hasItems && requestedMethod === undefined && body.siteReference === undefined) {
      return NextResponse.json({ error: 'Aucune donnée à mettre à jour' }, { status: 400 });
    }

    // An issued invoice is immutable except for legitimate payment/status changes.
    // Historical corrections must be performed through a credit note or correction document.
    const hasDocumentChanges = hasClientId || hasDueDate || hasNotes || hasGlobalDiscount || hasItems || requestedMethod !== undefined || body.siteReference !== undefined;
    if (!canEditInvoiceDocument(existing.status) && hasDocumentChanges) {
      return NextResponse.json(
        { error: 'Facture émise : contenu non modifiable. Créez un avoir ou une facture rectificative.' },
        { status: 409 }
      );
    }

    if (hasStatus) {
      const nextStatus = String(body.status ?? '').trim();
      if (!isAllowedInvoiceTransition(existing.status, nextStatus)) {
        return NextResponse.json(
          { error: 'Transition de statut interdite pour cette facture' },
          { status: 409 }
        );
      }
    }

    if (hasStatus && existing.status !== 'draft') {
      const existingCredits = await db.creditNote.count({ where: { invoiceId: id, userId: user.id } });
      if (existingCredits > 0 && body.status !== existing.status) {
        return NextResponse.json({ error: 'Facture intégralement créditée : statut verrouillé.' }, { status: 409 });
      }
    }

    const firstIssue = existing.status === 'draft' &&
      (body.status === 'sent' || body.status === 'paid');
    if (firstIssue && hasDocumentChanges) {
      return NextResponse.json({
        error: 'Modifiez le brouillon avant de procéder à son émission.',
      }, { status: 409 });
    }

    // PDF rendering and storage occur inside the invoice update transaction.
    // A concurrent draft update cannot change the issued document.

    const updateData: Prisma.InvoiceUpdateInput = {};
    if (body.siteReference !== undefined) updateData.siteReference = site.data ?? null;
    if (requestedMethod !== undefined) updateData.paymentMethod = requestedMethod;

    if (hasClientId) {
      const clientId = String(body.clientId ?? '').trim();
      if (!clientId) {
        return NextResponse.json({ error: 'Client invalide' }, { status: 400 });
      }

      const client = await db.client.findFirst({
        where: { id: clientId, userId: user.id },
        select: { id: true },
      });

      if (!client) {
        return NextResponse.json({ error: 'Client non trouvé' }, { status: 404 });
      }

      if (existing.devisId) {
        const linkedDevis = await db.devis.findFirst({
          where: { id: existing.devisId, userId: user.id },
          select: { clientId: true },
        });

        if (linkedDevis && linkedDevis.clientId !== clientId) {
          return NextResponse.json(
            { error: "Impossible de changer de client: facture liee a un devis d'un autre client" },
            { status: 400 }
          );
        }
      }

      updateData.client = { connect: { id: clientId } };
    }

    if (hasStatus) {
      const status = String(body.status ?? '').trim();
      if (!isInvoiceStatus(status)) {
        return NextResponse.json({ error: 'Statut de facture invalide' }, { status: 400 });
      }
      updateData.status = status;
    }

    if (hasDueDate) {
      const parsedDate = parseDate(body.dueDate, "Date d'échéance");
      if (parsedDate.error || !parsedDate.value) {
        return NextResponse.json({ error: parsedDate.error }, { status: 400 });
      }
      updateData.dueDate = parsedDate.value;
    }

    if (hasNotes) {
      const notesRaw = body.notes;
      if (notesRaw == null) {
        updateData.notes = null;
      } else {
        const notes = String(notesRaw).trim();
        updateData.notes = notes || null;
      }
    }

    if (hasGlobalDiscount) {
      const globalDiscount = Number(body.globalDiscount);
      if (!Number.isFinite(globalDiscount) || globalDiscount < 0 || globalDiscount > 100) {
        return NextResponse.json(
          { error: 'La remise globale doit être comprise entre 0 et 100' },
          { status: 400 }
        );
      }
      updateData.globalDiscount = globalDiscount;
    }

    let parsedItems: InvoiceItemInput[] | null = null;
    if (hasItems) {
      if (!Array.isArray(body.items) || body.items.length === 0) {
        return NextResponse.json(
          { error: 'La facture doit contenir au moins un article' },
          { status: 400 }
        );
      }

      parsedItems = [];
      for (let i = 0; i < body.items.length; i += 1) {
        const parsed = parseInvoiceItem(body.items[i], i);
        if (parsed.error || !parsed.value) {
          return NextResponse.json({ error: parsed.error }, { status: 400 });
        }
        parsedItems.push(parsed.value);
      }
    }

    if (parsedItems && !validBillingBalance(parsedItems, user.vatRegime === 'franchise')) {
      return NextResponse.json({ error: 'Les remises dépassent la base du même taux de TVA.' }, { status: 400 });
    }

    const payment = updateData.status==='paid' && existing.status!=='paid'
      ? receiptSchema.safeParse(body.payments) : null;
    if(payment && (!payment.success || payment.data.rows.some(row=>!row.method))){
      return NextResponse.json({error:'Indiquez les dates et modes de règlement.'},{status:400});
    }
    const invoice = await db.$transaction(async (tx) => {
      const updated = await tx.invoice.update({
        where: { id: existing.id, userId: user.id, status: existing.status },
        data: {
          ...updateData,
          ...(parsedItems
            ? {
                items: {
                  deleteMany: {},
                  create: parsedItems.map((item) => ({
                    lineType: item.lineType,
                    designation: item.designation,
                    description: item.description || null,
                    quantity: item.quantity,
                    unit: item.unit || 'unité',
                    unitPrice: item.unitPrice,
                    tvaRate: item.tvaRate ?? 20,
                  })),
                },
              }
            : {}),
        },
        include: {
          client: true,
          items: { orderBy: { createdAt: 'asc' } },
          devis: { select: { id: true, number: true } },
        },
      });

      if(payment?.success){
        const {rows}=payment.data;
        const ht=net(updated);
        if(!valid(rows,ht)||amount(rows)!==ht)throw new Error('RECEIPT_AMOUNT');
        if(await writeReceipts(tx,user.id,id,payment.data)!==200)throw new Error('RECEIPT_CONFLICT');
      }
      if (firstIssue) {
        // The invoice row is locked by update() until this transaction commits.
        // The archived bytes correspond exactly to the row being issued.
        const pdf = await generateInvoicePDF(updated, user);
        const snapshot = makeInvoiceSnapshot(updated, user);
        await tx.invoiceArchive.create({
          data: {
            invoiceId: id,
            userId: user.id,
            pdfBytes: new Uint8Array(pdf),
            sha256: createHash('sha256').update(pdf).digest('hex'),
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return updated;
    });

    return NextResponse.json({ invoice });
  } catch (error) {
    if(error instanceof Error && error.message==='RECEIPT_AMOUNT')
      return NextResponse.json({error:'Vérifiez les dates et le total HT des règlements.'},{status:400});
    if(error instanceof Error && error.message==='RECEIPT_CONFLICT')
      return NextResponse.json({error:'Encaissements modifiés ailleurs. Fermez puis rouvrez la facture.'},{status:409});
    console.error('Invoice PUT error:', error);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return NextResponse.json(
          { error: 'Conflit de mise à jour: référence déjà utilisée' },
          { status: 409 }
        );
      }
      if (error.code === 'P2003') {
        return NextResponse.json(
          { error: 'Référence invalide: client ou devis non valide' },
          { status: 400 }
        );
      }
      if (error.code === 'P2025') {
        return NextResponse.json({ error: 'Statut de la facture modifié entre-temps. Actualisez la page.' }, { status: 409 });
      }
    }
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'ID de facture invalide' }, { status: 400 });
    }

    const existing = await db.invoice.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        status: true,
        devisId: true,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Facture non trouvée' }, { status: 404 });
    }
    if (!canEditInvoiceDocument(existing.status)) {
      return NextResponse.json(
        { error: 'Une facture émise ne peut pas être supprimée. Procédez par avoir ou rectification.' },
        { status: 409 }
      );
    }

    await db.$transaction(async (tx) => {
      await tx.invoice.delete({ where: { id: existing.id, userId: user.id, status: 'draft' } });

      if (existing.devisId) {
        await tx.devis.updateMany({
          where: {
            id: existing.devisId,
            userId: user.id,
            status: 'converted',
            signatureLocked: false,
          },
          data: { status: 'sent' },
        });
        await tx.devis.updateMany({where:{id:existing.devisId,userId:user.id,status:'converted',signatureLocked:true,signature:{is:{status:'signed'}}},data:{status:'accepted'}});
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Invoice DELETE error:', error);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return NextResponse.json({ error: 'Facture modifiée entre-temps. Actualisez la page.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
