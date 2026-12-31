'use client';
import { defaultPayment, paymentOptions } from '@/lib/document-payment';

import React, { useState } from 'react';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { quoteDiscountRateForTarget } from '@/lib/devis-pricing';
import { useAppStore } from '@/lib/store';
import { formatCurrency, calculateTotals } from '@/lib/helpers';
import type { Devis, DevisItem } from '@/lib/types';
import { validLinePrice, validBillingBalance } from '@/lib/billing-input';

const UNITS = [
  { value: 'unité', label: 'Unité' },
  { value: 'h', label: 'Heure' },
  { value: 'jour', label: 'Jour' },
  { value: 'mois', label: 'Mois' },
  { value: 'm', label: 'Mètre (m)' },
  { value: 'm²', label: 'Mètre carré (m²)' },
  { value: 'm³', label: 'Mètre cube (m³)' },
  { value: 'ml', label: 'Mètre linéaire (ml)' },
  { value: 'forfait', label: 'Forfait' },
  { value: 'ensemble', label: 'Ensemble' },
  { value: 'lot', label: 'Lot' },
  { value: 'pose', label: 'Pose' },
  { value: 'déplacement', label: 'Déplacement' },
  { value: 'kg', label: 'Kilogramme (kg)' },
  { value: 'ens', label: 'Ensemble' },
];

const LINE_TYPES = [
  { value: 'supply', label: 'Fourniture' },
  { value: 'labor', label: "Main-d’œuvre" },
  { value: 'service', label: 'Prestation' },
  { value: 'travel', label: 'Déplacement' },
  { value: 'discount', label: 'Remise commerciale' },
] as const;

const emptyItem = (): DevisItem => ({
  lineType: 'service',
  designation: '',
  description: '',
  quantity: 1,
  unit: 'unité',
  unitPrice: 0,
  tvaRate: 0,
});

interface DevisFormProps {
  editingDevisId: string | null;
}

export function DevisForm({ editingDevisId }: DevisFormProps) {
  const {
    showDevisForm,
    settings,
    clients,
    devis,
    setShowDevisForm,
    createDevis,
    updateDevis,
  } = useAppStore();

  const vatExempt = settings?.vatRegime === 'franchise';
  const priceLabel = vatExempt ? 'TTC' : 'HT';

  const existing = editingDevisId ? devis.find((d: Devis) => d.id === editingDevisId) : null;

  const d = new Date();
  d.setDate(d.getDate() + 30);

  const [selectedPayment, setSelectedPayment] = useState<string | null>(null);
  const paymentMethod = selectedPayment ?? defaultPayment(existing?.paymentMethod ?? settings?.paymentMethod);
  const [clientId, setClientId] = useState(() => existing?.clientId || '');
  const [items, setItems] = useState<DevisItem[]>(
    () => existing?.items.length
      ? existing.items.map((i: DevisItem) => ({
          ...i,
          designation: i.designation || '',
          description: i.description || '',
        }))
      : [emptyItem()]
  );
  const [siteReference, setSiteReference] = useState(() => existing?.siteReference || '');
  const [notes, setNotes] = useState(() => existing?.notes || '');
  const [globalDiscount, setGlobalDiscount] = useState(() => existing?.globalDiscount || 0);
  const [targetTotalInput, setTargetTotalInput] = useState(
    () => existing?.targetTotalTtc != null ? existing.targetTotalTtc.toFixed(2) : ''
  );
  const [showEarlyExecutionRequest, setShowEarlyExecutionRequest] = useState(
    () => existing?.showEarlyExecutionRequest === true
  );
  const [validUntil, setValidUntil] = useState(
    () => existing?.validUntil ? existing.validUntil.split('T')[0] : d.toISOString().split('T')[0]
  );
  const [issueDate, setIssueDate] = useState(() => existing?.issueDate?.split('T')[0] || '');
  const canEditIssueDate = existing?.status === 'draft';
  const issueDateInvalid = Boolean(
    editingDevisId && canEditIssueDate && (!issueDate || (validUntil && issueDate > validUntil))
  );
  const [loading, setLoading] = useState(false);

  const updateItem = (index: number, field: keyof DevisItem, value: string | number) => {
    setItems((prev) => {
      const copy = [...prev];
      const current = copy[index];
      if (field === 'lineType') {
        const lineType = value as NonNullable<DevisItem['lineType']>;
        copy[index] = {
          ...current, lineType,
          unitPrice: lineType === 'discount' ? -Math.abs(current.unitPrice) : Math.abs(current.unitPrice),
          ...(lineType === 'discount' && !current.designation.trim() ? { designation: 'Remise commerciale', unit: 'forfait' } : {}),
        };
      } else {
        copy[index] = { ...current, [field]: value };
      }
      return copy;
    });
  };

  const addItem = () => setItems((prev) => [...prev, emptyItem()]);
  const removeItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const totals = calculateTotals(items.map((item) => ({ ...item, tvaRate: vatExempt ? 0 : item.tvaRate })));
  const linesInvalid = items.some(item => !validLinePrice(item.lineType ?? 'service', item.unitPrice) || !(item.quantity > 0)) ||
    !validBillingBalance(items, vatExempt);
  const hasLineDiscount = items.some(item => item.lineType === 'discount');
  const wanted = targetTotalInput.trim();
  const parsedTarget = Number(wanted.replace(',', '.'));
  const targetInvalid = wanted !== '' && (linesInvalid ||
    !/^\d+(?:[.,]\d{1,2})?$/.test(wanted) ||
    !Number.isFinite(parsedTarget) ||
    parsedTarget > totals.totalTtc ||
    parsedTarget < 0
  );
  const targetTotalTtc = wanted !== '' && !targetInvalid ? Math.round(parsedTarget * 100) / 100 : null;
  const effectiveDiscount = targetTotalTtc !== null
    ? quoteDiscountRateForTarget(totals.totalTtc, targetTotalTtc)
    : globalDiscount;
  const finalTotal = targetTotalTtc !== null
    ? targetTotalTtc
    : Math.round(totals.totalTtc * (1 - globalDiscount / 100) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || items.length === 0 || linesInvalid || targetInvalid || issueDateInvalid) return;
    setLoading(true);
    const data = {
      paymentMethod,
      clientId,
      siteReference: siteReference.trim() || null,
      items: items.map(({ lineType, designation, description, quantity, unit, unitPrice, tvaRate }) => ({
        lineType: lineType ?? 'service',
        designation: designation || 'Sans titre',
        description: description || null,
        quantity: Number(quantity),
        unit,
        unitPrice: Number(unitPrice),
        tvaRate: Number(tvaRate),
      })),
      notes: notes || null,
      globalDiscount: effectiveDiscount,
      targetTotalTtc,
      showEarlyExecutionRequest,
      ...(editingDevisId && canEditIssueDate ? { issueDate } : {}),
      validUntil: validUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };
    let err: string | null;
    if (editingDevisId) {
      err = await updateDevis(editingDevisId, data);
    } else {
      err = await createDevis(data);
    }
    setLoading(false);
    if (err) alert(err);
    else setShowDevisForm(false);
  };

  return (
    <Dialog open={showDevisForm} onOpenChange={(open) => { if (!open) setShowDevisForm(false); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{editingDevisId ? 'Modifier le devis' : 'Nouveau devis'}</DialogTitle>
          <DialogDescription className="sr-only">Renseignez les informations puis enregistrez vos modifications.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Client */}
          <div className="space-y-2">
            <Label>Client *</Label>
            <Select value={clientId} onValueChange={setClientId} required>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder="Sélectionner un client" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.company ? `${c.company} - ${c.name}` : c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="quote-payment">Mode de règlement *</Label>
            <Select value={paymentMethod} onValueChange={setSelectedPayment} required>
              <SelectTrigger id="quote-payment" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {paymentOptions.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="devis-site-reference">Référence du chantier</Label>
            <Input
              id="devis-site-reference"
              value={siteReference}
              onChange={(e) => setSiteReference(e.target.value)}
              maxLength={120}
              placeholder="Ex. : CH-2026-042 - Rénovation cuisine, Lyon"
              aria-describedby="devis-site-reference-help"
            />
            <p id="devis-site-reference-help" className="text-xs text-muted-foreground">
              Facultatif. Affiché sur le PDF et repris sur la facture issue du devis.
            </p>
          </div>

          {/* Line items */}
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Label className="font-semibold text-base">Articles</Label>
              <Button type="button" variant="outline" size="sm" onClick={addItem} className="w-full sm:w-auto">
                <Plus className="w-4 h-4 mr-1.5" />
                Ajouter une ligne
              </Button>
            </div>

            <div className="space-y-3">
              {items.map((item, idx) => (
                <div key={idx} className="border rounded-lg bg-muted/20 p-3 space-y-4 sm:p-4">
                  <div className="max-w-xs">
                    <Label className="text-xs font-medium text-muted-foreground mb-1 block">Type de ligne</Label>
                    <Select value={item.lineType ?? 'service'} onValueChange={(v) => updateItem(idx, 'lineType', v)}>
                      <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {LINE_TYPES.map(type => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {/* Row 1: Designation + Description */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="min-w-0 md:col-span-4">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        Désignation *
                      </Label>
                      <Input
                        value={item.designation}
                        onChange={(e) => updateItem(idx, 'designation', e.target.value)}
                        placeholder="Ex: Installation tableau électrique"
                        required
                      />
                    </div>
                    <div className="min-w-0 md:col-span-8">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        Description
                      </Label>
                      <Textarea
                        value={item.description || ''}
                        onChange={(e) => updateItem(idx, 'description', e.target.value)}
                        placeholder="Détails complémentaires (optionnel)..."
                        className="min-h-[38px] resize-none"
                        rows={1}
                      />
                    </div>
                  </div>

                  {/* Row 2: Quantité, Unité, Prix, TVA, Total, Delete */}
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-12 md:items-end">
                    <div className="min-w-0">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        Quantité
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.quantity}
                        onChange={(e) => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                        required
                      />
                    </div>
                    <div className="min-w-0 md:col-span-2">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        Unité
                      </Label>
                      <Select value={item.unit} onValueChange={(v) => updateItem(idx, 'unit', v)}>
                        <SelectTrigger className="w-full min-w-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {UNITS.map((u) => (
                            <SelectItem key={u.value} value={u.value}>
                              {u.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="min-w-0 md:col-span-2">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        Prix unit. {priceLabel}
                      </Label>
                      <Input
                        type="number"
                        min={item.lineType === 'discount' ? -1000000000 : 0}
                        max={item.lineType === 'discount' ? -0.01 : 1000000000}
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) => updateItem(idx, 'unitPrice', parseFloat(e.target.value) || 0)}
                        required
                      />
                    </div>
                    <div className="min-w-0 md:col-span-3">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        TVA %
                      </Label>
                      <Select
                        value={String(item.tvaRate)}
                        onValueChange={(v) => updateItem(idx, 'tvaRate', parseFloat(v))}
                      >
                        <SelectTrigger className="w-full min-w-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">0% (Auto-entrepreneur)</SelectItem>
                          <SelectItem value="5.5">5,5%</SelectItem>
                          <SelectItem value="10">10%</SelectItem>
                          <SelectItem value="20">20%</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 min-w-0 md:col-span-2">
                      <Label className="text-xs font-medium text-muted-foreground mb-1 block">
                        Total {priceLabel}
                      </Label>
                      <div className="flex min-w-0 items-center h-9 px-3 bg-muted rounded-md border text-sm font-semibold">
                        {formatCurrency(item.quantity * item.unitPrice)}
                      </div>
                    </div>
                    <div className="col-span-2 flex justify-end items-center md:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-muted-foreground hover:text-red-500"
                        onClick={() => removeItem(idx)}
                        disabled={items.length <= 1}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Separator />

          {/* Totals */}
          <div className="bg-muted/50 rounded-lg p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span>{vatExempt ? 'Total TTC brut' : 'Total HT brut'}</span>
              <span className="font-medium">{formatCurrency(totals.totalHt)}</span>
            </div>
            {!vatExempt && Object.entries(totals.tvaDetails).map(([rate, amount]) => (
              <div key={rate} className="flex justify-between text-sm text-muted-foreground">
                <span>TVA {rate}%</span>
                <span>{formatCurrency(amount)}</span>
              </div>
            ))}
            <div className="flex justify-between text-sm">
              <span>{vatExempt ? 'TVA non applicable' : 'Total TVA'}</span>
              <span>{formatCurrency(totals.totalTva)}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold">
              <span>Total TTC</span>
              <span>{formatCurrency(totals.totalTtc)}</span>
            </div>
            <Separator />
            {linesInvalid && <p role="alert" className="text-sm text-destructive">Vérifiez les montants : seules les remises peuvent être négatives et elles ne peuvent pas dépasser la base du même taux de TVA.</p>}
            {hasLineDiscount && effectiveDiscount > 0 && <p role="status" className="text-sm text-muted-foreground">Une remise globale est également appliquée. Vérifiez que la remise commerciale n'est pas comptée deux fois.</p>}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Label className="text-sm whitespace-nowrap">Remise (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={targetTotalTtc !== null ? effectiveDiscount.toFixed(2) : globalDiscount}
                  onChange={(e) => {
                    setTargetTotalInput('');
                    setGlobalDiscount(parseFloat(e.target.value) || 0);
                  }}
                  className="w-24 h-8"
                />
              </div>
              <span className="text-lg font-bold">{formatCurrency(finalTotal)}</span>
            </div>
            <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <Label htmlFor="devis-target-total">Total TTC souhaité (€)</Label>
                <p className="text-xs text-muted-foreground">
                  Saisissez le montant final exact : la remise se calcule automatiquement.
                </p>
              </div>
              <Input
                id="devis-target-total"
                type="text"
                inputMode="decimal"
                value={targetTotalInput}
                onChange={(e) => setTargetTotalInput(e.target.value)}
                placeholder="Ex. : 250,00"
                aria-invalid={targetInvalid}
                className="w-full sm:w-36"
              />
            </div>
            {targetInvalid && (
              <p className="text-sm text-destructive" role="alert">
                Indiquez un montant de 0 € à {formatCurrency(totals.totalTtc)}, avec au maximum deux décimales.
              </p>
            )}
            {targetTotalTtc !== null && (
              <p className="text-xs text-muted-foreground">
                Remise affichée à 2 décimales ; le calcul exact est conservé pour obtenir le total choisi.
              </p>
            )}
          </div>

          {/* Date + Notes */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              {editingDevisId && (
                <div className="space-y-1 pb-2">
                  <Label htmlFor="devis-issue-date">Date d&apos;émission</Label>
                  <Input
                    id="devis-issue-date"
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    disabled={!canEditIssueDate}
                    aria-invalid={issueDateInvalid}
                    required={canEditIssueDate}
                  />
                  <p className="text-xs text-muted-foreground">
                    {canEditIssueDate
                      ? 'Modifiable tant que le devis est en brouillon. La date est reprise sur le PDF.'
                      : 'Date verrouillée après émission du devis. Établissez une révision si nécessaire.'}
                  </p>
                </div>
              )}
              <Label htmlFor="devis-valid">Valide jusqu&apos;au</Label>
              <Input
                id="devis-valid"
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                required
              />
              {issueDateInvalid && (
                <p role="alert" className="text-xs text-destructive">
                  La date d&apos;émission est obligatoire et ne peut pas dépasser la date de validité.
                </p>
              )}
              <div className="mt-3 rounded-lg border p-3 space-y-2">
                <label className="flex cursor-pointer items-start gap-2 text-sm font-medium">
                  <Checkbox
                    checked={showEarlyExecutionRequest}
                    onCheckedChange={(checked) => setShowEarlyExecutionRequest(checked === true)}
                    aria-label="Ajouter la demande expresse d'exécution anticipée au devis"
                  />
                  <span>Ajouter la demande expresse d&apos;exécution anticipée au devis</span>
                </label>
                <p className="text-xs text-muted-foreground">
                  Si activé : une case vide, le texte légal et la zone date/signature apparaissent sous la validité du devis PDF.
                  Le client doit cocher et signer lui-même ; cette option ne vaut pas accord.
                  Retirez toute ancienne copie de cette clause des notes pour éviter un doublon.
                </p>
                {showEarlyExecutionRequest && (
                  <div className="space-y-2 rounded-md bg-muted/50 p-3 text-xs leading-relaxed">
                    <p className="font-semibold">☐ DEMANDE EXPRESSE D&apos;EXÉCUTION ANTICIPÉE</p>
                    <p>
                      Je demande expressément à NEOVOLT de commencer les prestations avant
                      l&apos;expiration du délai légal de rétractation de 14 jours, lorsqu&apos;il est applicable.
                    </p>
                    <p>
                      Je reconnais avoir été informé qu&apos;après exécution intégrale de la prestation
                      de services, je perdrai mon droit de rétractation pour cette prestation,
                      conformément aux dispositions légales applicables.
                    </p>
                    <p className="font-medium">Date : __________ Signature du client : ____________________</p>
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="devis-notes">Notes / Conditions</Label>
              <Textarea
                id="devis-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Acompte de 30% à la commande..."
                className="min-h-[38px] resize-none"
                rows={1}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowDevisForm(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={loading || !clientId || items.length === 0 || linesInvalid || targetInvalid || issueDateInvalid}>
              {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editingDevisId ? 'Mettre à jour' : 'Créer le devis'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
