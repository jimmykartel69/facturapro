'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  RefreshCcw,
  Send,
  Check,
  X,
  Trash2,
  Loader2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { needsQuoteDeletionConfirmation } from '@/lib/quote-deletion';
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
import { formatDate, formatCurrency, getDevisStatusBadge, calculateTotals } from '@/lib/helpers';
import type { Devis, DevisStatus } from '@/lib/types';

interface DevisDetailFull extends Devis {
  invoice?: { id: string; number: string; status: string } | null;
  signatureLocked?: boolean;
  signature?: { status:string; expiresAt:string; attempts:number; signedAt?:string; signerName?:string; signerRole?:string } | null;
}

export function DevisDetail() {
  const {
    settings,
    fetchSettings,
    selectedDevisId,
    setSelectedDevisId,
    updateDevisStatus,
    deleteDevis,
    convertDevisToInvoice,
    setEditingDevisId,
  } = useAppStore();
  useEffect(() => { void fetchSettings(); }, [fetchSettings]);
  const storedDevis = useAppStore((state) => state.devis.find((entry) => entry.id === selectedDevisId));
  const [devis, setDevis] = useState<DevisDetailFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [signatureLink,setSignatureLink]=useState<{url:string;code:string;expiresAt:string;devisId:string}|null>(null);
  const fetchIdRef = useRef(0);

  useEffect(() => {
    if (!selectedDevisId) return;
    const id = ++fetchIdRef.current;
    fetch(`/api/devis/${selectedDevisId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (id === fetchIdRef.current) {
          if (data.devis) setDevis(data.devis);
          else setSelectedDevisId(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (id === fetchIdRef.current) {
          setSelectedDevisId(null);
          setLoading(false);
        }
      });
    return () => { fetchIdRef.current++; };
  }, [selectedDevisId, setSelectedDevisId, storedDevis]);

  const handleStatus = async (status: DevisStatus) => {
    if (!selectedDevisId) return;
    setActionLoading(status);
    const err = await updateDevisStatus(selectedDevisId, status);
    setActionLoading(null);
    if (err) alert(err);
    else refetchDevis();
  };

  const handleConvert = async () => {
    if (!selectedDevisId) return;
    setActionLoading('convert');
    const err = await convertDevisToInvoice(selectedDevisId);
    setActionLoading(null);
    if (err) alert(err);
    else refetchDevis();
  };

  const handleDelete = async () => {
    if (!selectedDevisId) return;
    setActionLoading('delete');
    const err = await deleteDevis(selectedDevisId, deleteConfirmation);
    setActionLoading(null);
    if (err) alert(err);
    else { setShowDelete(false); setSelectedDevisId(null); }
  };

  const handleSignature = async (revoke=false) => {
    if(!selectedDevisId)return;
    const id=selectedDevisId;
    setActionLoading('signature');
    try{
      const r=await fetch('/api/devis/'+id+'/signature',{method:revoke?'DELETE':'POST'});
      const d=await r.json();
      if(!r.ok)throw Error(d.error);
      setSignatureLink(revoke?null:{...d,devisId:id});
      refetchDevis();
    }catch(e){alert(e instanceof Error?e.message:'Erreur de signature');}finally{setActionLoading(null);}
  };
  const handlePdf = () => {
    if (!selectedDevisId) return;
    const preview = devis?.status === 'draft' && !devis.signatureLocked
      ? `?preview=${Date.now()}`
      : '';
    window.open(`/api/devis/${selectedDevisId}/pdf${preview}`, '_blank', 'noopener');
  };
  const refetchDevis = () => {
    if (!selectedDevisId) return;
    fetch(`/api/devis/${selectedDevisId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => { if (data.devis) setDevis(data.devis); });
  };

  if (!selectedDevisId) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!devis) return null;

  const vatExempt = settings?.vatRegime === 'franchise';
  const priceLabel = vatExempt ? 'TTC' : 'HT';
  const totals = calculateTotals(devis.items.map((item) => ({ ...item, tvaRate: vatExempt ? 0 : item.tvaRate })));
  const finalTotal = devis.targetTotalTtc != null
    ? devis.targetTotalTtc
    : Math.round(totals.totalTtc * (1 - devis.globalDiscount / 100) * 100) / 100;
  const discountAmount = totals.totalTtc - finalTotal;
  const canEdit = devis.status !== 'converted' && !devis.signatureLocked;
  const canDelete = devis.status !== 'converted';
  const confirmDeletion = needsQuoteDeletionConfirmation(devis);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => setSelectedDevisId(null)} className="text-muted-foreground">
        <ArrowLeft className="w-4 h-4 mr-1.5" />
        Retour à la liste
      </Button>

      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h2 className="text-xl font-bold font-mono">{devis.number}</h2>
            {getDevisStatusBadge(devis.status as DevisStatus)}
          </div>
          <p className="text-sm text-muted-foreground">
            {devis.client.company || devis.client.name}
            {devis.client.company && devis.client.name && ` — ${devis.client.name}`}
          </p>
          {devis.paymentMethod && <p className="text-sm text-muted-foreground">Règlement prévu · {devis.paymentMethod}</p>}
          {devis.siteReference && (
            <p className="text-sm mt-2 break-words">
              <span className="text-muted-foreground">Référence du chantier : </span>
              {devis.siteReference}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditingDevisId(devis.id)}>Modifier</Button>
          )}
          <Button variant="outline" size="sm" onClick={handlePdf}>
            <Download className="w-4 h-4 mr-1.5" />
            {devis.signature?.status==='signed'?'PDF accepté':'PDF'}
          </Button>
          {devis.status === 'draft' && (
            <Button variant="outline" size="sm" onClick={() => handleStatus('sent')} disabled={!!actionLoading}>
              {actionLoading === 'sent' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
              Envoyer
            </Button>
          )}
          {devis.status === 'sent' && !devis.signatureLocked && (
            <>
              <Button size="sm" onClick={() => handleStatus('accepted')} disabled={!!actionLoading}>
                {actionLoading === 'accepted' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                Accepter
              </Button>
              <Button variant="outline" size="sm" className="text-red-600" onClick={() => handleStatus('refused')} disabled={!!actionLoading}>
                {actionLoading === 'refused' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <X className="w-4 h-4 mr-1.5" />}
                Refuser
              </Button>
            </>
          )}
          {(devis.status === 'accepted' || (devis.status === 'sent' && !devis.signatureLocked)) && (
            <Button size="sm" onClick={handleConvert} disabled={actionLoading === 'convert'}>
              {actionLoading === 'convert' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <RefreshCcw className="w-4 h-4 mr-1.5" />}
              Convertir en facture
            </Button>
          )}
          {canDelete && <Button variant="outline" size="sm" className="text-red-600" onClick={() => {setDeleteConfirmation('');setShowDelete(true);}}>
            <Trash2 className="w-4 h-4 mr-1.5" />
            Supprimer
          </Button>}
        </div>
      </div>

      <CgvVersionChoice type="devis" documentId={devis.id} />
      <Card><CardContent className="p-4 space-y-3">
        <h3 className="font-semibold">Signature en ligne</h3>
        {devis.status==='draft'&&<p className="text-sm text-muted-foreground">Marquez le devis comme envoyé pour figer sa version et créer un lien d’acceptation.</p>}
        {devis.status==='sent'&&!devis.signatureLocked&&<Button disabled={!!actionLoading} onClick={()=>handleSignature()}>Créer un lien de signature</Button>}
        {devis.signature?.status==='pending'&&<>
          <p className="text-sm">Demande en cours • valable jusqu’au {formatDate(devis.signature.expiresAt)} • {devis.signature.attempts}/5 erreurs de code.</p>
          <Button variant="outline" disabled={!!actionLoading} onClick={()=>handleSignature(true)}>Révoquer le lien</Button>
          <Button variant="ghost" onClick={refetchDevis}>Actualiser le statut</Button>
        </>}
        {devis.signature?.status==='signed'&&<><p className="text-sm font-medium text-green-700">Accepté en ligne par {devis.signature.signerName} le {formatDate(devis.signature.signedAt || '')}.</p><a className="underline text-sm" href={'/api/devis/'+devis.id+'/signature/receipt'}>Télécharger la preuve d’acceptation</a><a className="block underline text-sm" href={'/api/devis/'+devis.id+'/pdf?original=1'} target="_blank" rel="noreferrer">Télécharger le PDF original archivé</a></>}
        {signatureLink?.devisId===devis.id&&devis.signature?.status!=='signed'&&<>
          <p className="text-sm text-muted-foreground">Copiez le lien et transmettez le code par un canal distinct (par téléphone, par exemple). Ces informations ne seront plus affichées après avoir quitté la page.</p>
          <div className="break-all text-sm border rounded p-2">{signatureLink.url}</div>
          <Button variant="outline" onClick={()=>navigator.clipboard.writeText(signatureLink.url)}>Copier le lien WhatsApp</Button>
          <p className="font-mono font-semibold">Code : {signatureLink.code}</p>
          <Button variant="outline" onClick={()=>navigator.clipboard.writeText(signatureLink.code)}>Copier le code</Button>
        </>}
      </CardContent></Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Date d&apos;émission</p>
            <p className="text-sm font-medium">{formatDate(devis.issueDate)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Valide jusqu&apos;au</p>
            <p className="text-sm font-medium">{formatDate(devis.validUntil)}</p>
          </CardContent>
        </Card>
        {devis.invoice && (
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Facture associée</p>
              <p className="text-sm font-medium mt-1">{devis.invoice.number}</p>
            </CardContent>
          </Card>
        )}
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
              {devis.items.map((item, idx) => (
                <TableRow key={idx}>
                  <TableCell className="text-sm font-medium">{item.designation || item.description || '-'}</TableCell>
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
          <div className="flex justify-end">
            <div className="w-72 space-y-2">
              <div className="flex justify-between text-sm"><span>{vatExempt ? 'Total TTC brut' : 'Total HT brut'}</span><span>{formatCurrency(totals.totalHt)}</span></div>
              {!vatExempt && Object.entries(totals.tvaDetails).map(([rate, amount]) => (
                <div key={rate} className="flex justify-between text-sm text-muted-foreground"><span>TVA {rate}%</span><span>{formatCurrency(amount)}</span></div>
              ))}
              <div className="flex justify-between text-sm"><span>{vatExempt ? 'TVA non applicable' : 'Total TVA'}</span><span>{formatCurrency(totals.totalTva)}</span></div>
              <Separator />
              <div className="flex justify-between text-sm font-semibold"><span>Total TTC</span><span>{formatCurrency(totals.totalTtc)}</span></div>
              {devis.globalDiscount > 0 && (
                <div className="flex justify-between text-sm text-emerald-600"><span>Remise ({devis.globalDiscount.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}%)</span><span>-{formatCurrency(discountAmount)}</span></div>
              )}
              <div className="flex justify-between text-lg font-bold"><span>Net à payer</span><span>{formatCurrency(finalTotal)}</span></div>
            </div>
          </div>
        </CardContent>
      </Card>

      {devis.notes && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{devis.notes}</p>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={showDelete} onOpenChange={setShowDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce devis ?</AlertDialogTitle>
            <AlertDialogDescription>{confirmDeletion ? 'Cette suppression définitive retire le devis, son PDF archivé et sa preuve de signature éventuelle. Le lien de signature cessera de fonctionner. Conservez une copie des documents avant de continuer.' : 'Cette action est irréversible.'}</AlertDialogDescription>
          </AlertDialogHeader>
          {confirmDeletion && <div className="space-y-2"><label htmlFor="confirm-quote-detail" className="text-sm">Saisissez {devis.number} pour confirmer.</label><Input id="confirm-quote-detail" value={deleteConfirmation} onChange={e=>setDeleteConfirmation(e.target.value)} autoComplete="off" /></div>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!actionLoading}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={!!actionLoading || (confirmDeletion && deleteConfirmation !== devis.number)} className="bg-red-600 hover:bg-red-700">
              {actionLoading === 'delete' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
