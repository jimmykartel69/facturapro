'use client';

import { InvoiceSummary } from './invoice-summary';
import {PaymentDialog} from './payment-dialog';
import {fr,euro,type Entry} from '@/lib/receipts';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Send,
  CheckCircle,
  XCircle,
  Trash2,
  Loader2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CgvVersionChoice } from '@/components/facturapro/cgv-version-choice';
import { useAppStore } from '@/lib/store';
import { formatDate, formatCurrency, getInvoiceStatusBadge } from '@/lib/helpers';
import type { Invoice, InvoiceStatus } from '@/lib/types';
import { CreditNotesSection } from '@/components/facturapro/credit-notes-section';

export function InvoiceDetail() {
  const {
    settings,
    selectedInvoiceId,
    setSelectedInvoiceId,
    updateInvoiceStatus,
    setEditingInvoiceId,
    showInvoiceForm,
    deleteInvoice,
  } = useAppStore();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [payments,setPayments]=useState<{version:number;rows:Entry[]}|null>(null);
  const [payOpen,setPayOpen]=useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const fetchIdRef = useRef(0);

  useEffect(() => {
    if (!selectedInvoiceId || showInvoiceForm) return;
    const id = ++fetchIdRef.current;
    fetch(`/api/invoices/${selectedInvoiceId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (id === fetchIdRef.current) {
          if (data.invoice) {setInvoice(data.invoice);setPayments(data.payments??null);}
          else setSelectedInvoiceId(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (id === fetchIdRef.current) {
          setSelectedInvoiceId(null);
          setLoading(false);
        }
      });
    return () => { fetchIdRef.current++; };
  }, [selectedInvoiceId, setSelectedInvoiceId, showInvoiceForm]);

  const handleStatus = async (status: InvoiceStatus) => {
    if (!selectedInvoiceId) return;
    setActionLoading(status);
    const err = await updateInvoiceStatus(selectedInvoiceId, status);
    setActionLoading(null);
    if (err) alert(err);
    else {
      fetch(`/api/invoices/${selectedInvoiceId}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => { if (data.invoice) {setInvoice(data.invoice);setPayments(data.payments??null);} });
    }
  };

  const handlePdf = () => {
    if (!selectedInvoiceId) return;
    const preview = invoice?.status === 'draft' ? `?preview=${Date.now()}` : '';
    window.open(`/api/invoices/${selectedInvoiceId}/pdf${preview}`, '_blank', 'noopener');
  };
  const handleDelete = async () => {
    if (!selectedInvoiceId) return;
    setActionLoading('delete');
    const err = await deleteInvoice(selectedInvoiceId);
    setActionLoading(null);
    if (err) alert(err);
    else {
      setShowDelete(false);
      setSelectedInvoiceId(null);
    }
  };

  if (!selectedInvoiceId) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!invoice) return null;

  const vatExempt = settings?.vatRegime === 'franchise';
  const priceLabel = vatExempt ? 'TTC' : 'HT';
  const canEdit = invoice.status === 'draft';

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => setSelectedInvoiceId(null)} className="text-muted-foreground">
        <ArrowLeft className="w-4 h-4 mr-1.5" />
        Retour à la liste
      </Button>

      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h2 className="text-xl font-bold font-mono">{invoice.number}</h2>
            {getInvoiceStatusBadge(invoice.status as InvoiceStatus)}
          </div>
          <p className="text-sm text-muted-foreground">
            {invoice.client.company || invoice.client.name}
            {invoice.client.company && invoice.client.name && ` — ${invoice.client.name}`}
          </p>
          {invoice.paymentMethod && <p className="text-sm text-muted-foreground">Règlement prévu · {invoice.paymentMethod}</p>}
          {invoice.siteReference && (
            <p className="text-sm mt-2 break-words">
              <span className="text-muted-foreground">Référence du chantier : </span>
              {invoice.siteReference}
            </p>
          )}
          {invoice.devis && (
            <p className="text-xs text-muted-foreground mt-1">
              Devis d&apos;origine : {invoice.devis.number}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditingInvoiceId(invoice.id)}>Modifier</Button>
          )}
          <Button variant="outline" size="sm" onClick={handlePdf}>
            <Download className="w-4 h-4 mr-1.5" />
            Télécharger PDF
          </Button>
          {invoice.status === 'draft' && (
            <Button variant="outline" size="sm" onClick={() => handleStatus('sent')} disabled={!!actionLoading}>
              {actionLoading === 'sent' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
              Émettre
            </Button>
          )}
          {(invoice.status === 'sent' || invoice.status === 'overdue') && (
            <Button size="sm" onClick={()=>setPayOpen(true)} disabled={!!actionLoading||!payments}>
              {actionLoading === 'paid' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-1.5" />}
              Marquer payée
            </Button>
          )}
          {invoice.status !== 'cancelled' && canEdit && (
            <Button variant="outline" size="sm" className="text-red-600" onClick={() => handleStatus('cancelled')} disabled={!!actionLoading}>
              {actionLoading === 'cancelled' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <XCircle className="w-4 h-4 mr-1.5" />}
              Annuler
            </Button>
          )}
          {invoice.status === 'draft' && <Button variant="outline" size="sm" className="text-red-600" onClick={() => setShowDelete(true)} disabled={!!actionLoading}>
            <Trash2 className="w-4 h-4 mr-1.5" />
            Supprimer
          </Button>}
        </div>
      </div>

      {payments && payOpen && <PaymentDialog invoice={invoice} payments={payments} close={()=>setPayOpen(false)}
        saved={value=>{setPayments(value);setInvoice({...invoice,status:'paid'});setPayOpen(false)}}/>}
      {payments && (invoice.status==='paid'||payments.rows.length>0) && (
        <section className="space-y-2 rounded-2xl border bg-card p-4 text-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Encaissements · Urssaf et impôts</h3>
            {invoice.status==='paid' && <Button variant="outline" size="sm" onClick={()=>setPayOpen(true)}>
              {payments.rows.length?'Modifier les règlements':'Renseigner le règlement'}
            </Button>}
          </div>
          {!payments.rows.length && <p className="text-amber-700">Aucune date d’encaissement renseignée.</p>}
          {payments.rows.map((r,i)=><div className="flex flex-wrap justify-between gap-2" key={i}>
            <span>{fr(r.date)} · {r.method||'Mode non renseigné'}</span>
            <strong>{euro(r.sales+r.services)} € HT</strong>
          </div>)}
        </section>
      )}
      {invoice.status !== 'draft' && (
        <CreditNotesSection
          invoiceId={invoice.id}
          status={invoice.status}
          archived={Boolean(invoice.archive)}
        />
      )}

      <CgvVersionChoice type="invoice" documentId={invoice.id} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Date d&apos;émission</p>
            <p className="text-sm font-medium">{formatDate(invoice.issueDate)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Date d&apos;échéance</p>
            <p className="text-sm font-medium">{formatDate(invoice.dueDate)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">Détail des articles</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Désignation</TableHead>
                <TableHead className="hidden sm:table-cell">Description</TableHead>
                <TableHead className="text-right">Qté</TableHead>
                <TableHead className="hidden sm:table-cell">Unité</TableHead>
                <TableHead className="text-right">P.U. {priceLabel}</TableHead>
                {!vatExempt && <TableHead className="hidden sm:table-cell text-right">TVA</TableHead>}
                <TableHead className="text-right">Total {priceLabel}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoice.items.map((item, idx) => (
                <TableRow key={idx}>
                  <TableCell className="text-sm font-medium"><span className="mr-2 text-xs text-muted-foreground">{idx + 1}.</span>{item.designation || item.description || '-'}</TableCell>
                  <TableCell className="hidden sm:table-cell text-sm text-muted-foreground">{item.description || '-'}</TableCell>
                  <TableCell className="text-right text-sm">{item.quantity}</TableCell>
                  <TableCell className="hidden sm:table-cell text-sm">{item.unit}</TableCell>
                  <TableCell className="text-right text-sm">{formatCurrency(item.unitPrice)}</TableCell>
                  {!vatExempt && <TableCell className="hidden sm:table-cell text-right text-sm">{item.tvaRate}%</TableCell>}
                  <TableCell className="text-right text-sm font-medium">{formatCurrency(item.quantity * item.unitPrice)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Separator className="my-4" />
          <div className="grid gap-4 md:grid-cols-2">
            {invoice.notes && <div className="min-w-0 rounded-xl bg-[#f1f6fc] p-3">
              <h3 className="mb-2 text-sm font-bold text-[#103b86]">Notes de la facture</h3>
              <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{invoice.notes}</p>
            </div>}
            <div className="md:col-start-2">
              <InvoiceSummary items={invoice.items} discount={invoice.globalDiscount} exempt={vatExempt} />
            </div>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={showDelete} onOpenChange={setShowDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette facture ?</AlertDialogTitle>
            <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!actionLoading}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={!!actionLoading} className="bg-red-600 hover:bg-red-700">
              {actionLoading === 'delete' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
