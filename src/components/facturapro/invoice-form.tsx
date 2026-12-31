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
import { useAppStore } from '@/lib/store';
import { InvoiceSummary } from './invoice-summary';
import { quoteGrossTtc, quoteDiscountRateForTarget } from '@/lib/devis-pricing';
import { formatCurrency } from '@/lib/helpers';
import type { Invoice, InvoiceItem } from '@/lib/types';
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

const emptyItem = (): InvoiceItem => ({
  lineType: 'service',
  designation: '',
  description: '',
  quantity: 1,
  unit: 'unité',
  unitPrice: 0,
  tvaRate: 0,
});

interface InvoiceFormProps {
  editingInvoiceId: string | null;
}

export function InvoiceForm({ editingInvoiceId }: InvoiceFormProps) {
  const {
    showInvoiceForm,
    settings,
    clients,
    invoices,
    setShowInvoiceForm,
    createInvoice,
    updateInvoice,
  } = useAppStore();

  const vatExempt = settings?.vatRegime === 'franchise';
  const priceLabel = vatExempt ? 'TTC' : 'HT';

  const existing = editingInvoiceId ? invoices.find((i: Invoice) => i.id === editingInvoiceId) : null;

  const d = new Date();
  d.setDate(d.getDate() + 30);

  const [selectedPayment, setSelectedPayment] = useState<string | null>(null);
  const paymentMethod = selectedPayment ?? defaultPayment(existing?.paymentMethod ?? settings?.paymentMethod);
  const [clientId, setClientId] = useState(() => existing?.clientId || '');
  const [items, setItems] = useState<InvoiceItem[]>(
    () => existing?.items.length
      ? existing.items.map((i: InvoiceItem) => ({
          ...i,
          designation: i.designation || '',
          description: i.description || '',
        }))
      : [emptyItem()]
  );
  const [notes, setNotes] = useState(() => existing?.notes || '');
  const [globalDiscount, setGlobalDiscount] = useState(() => existing?.globalDiscount || 0);
  const [dueDate, setDueDate] = useState(
    () => existing?.dueDate ? existing.dueDate.split('T')[0] : d.toISOString().split('T')[0]
  );
  const [loading, setLoading] = useState(false);

  const updateItem = (index: number, field: keyof InvoiceItem, value: string | number) => {
    setItems((prev) => {
      const copy = [...prev];
      const current = copy[index];
      if (field === 'lineType') {
        const lineType = value as NonNullable<InvoiceItem['lineType']>;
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

  const [target, setTarget] = useState('');
  const [siteReference, setSiteReference] = useState(() => existing?.siteReference ?? '');
  const linesInvalid = items.some(item => !validLinePrice(item.lineType ?? 'service', item.unitPrice) || !(item.quantity > 0)) ||
    !validBillingBalance(items, vatExempt);
  const hasLineDiscount = items.some(item => item.lineType === 'discount');
  const baseTtc = quoteGrossTtc(items, vatExempt);
  const targetAmount = Number(target.trim().replace(',', '.'));
  const targetInvalid = !!target.trim() && (linesInvalid || baseTtc < 0 || !Number.isFinite(baseTtc) ||
    !/^\d+(?:[.,]\d{1,2})?$/.test(target.trim()) || targetAmount > baseTtc + 0.000001);
  const targetActive = !!target.trim() && !targetInvalid;
  const effectiveDiscount = targetActive ? quoteDiscountRateForTarget(baseTtc, targetAmount) : globalDiscount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || items.length === 0 || linesInvalid || targetInvalid) return;
    setLoading(true);
    const data = {
      paymentMethod,
      clientId,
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
      siteReference: siteReference.trim() || null,
      dueDate: dueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };
    let err: string | null;
    if (editingInvoiceId) {
      err = await updateInvoice(editingInvoiceId, data);
    } else {
      err = await createInvoice(data);
    }
    setLoading(false);
    if (err) alert(err);
    else setShowInvoiceForm(false);
  };

  return (
    <Dialog open={showInvoiceForm} onOpenChange={(open) => { if (!open) setShowInvoiceForm(false); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{editingInvoiceId ? 'Modifier la facture' : 'Nouvelle facture'}</DialogTitle>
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
            <Label htmlFor="invoice-payment">Mode de règlement *</Label>
            <Select value={paymentMethod} onValueChange={setSelectedPayment} required>
              <SelectTrigger id="invoice-payment" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {paymentOptions.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="inv-site">Référence du chantier</Label>
            <Input id="inv-site" maxLength={120} value={siteReference} onChange={e => setSiteReference(e.target.value)} />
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
                    <Label className="text-xs font-medium text-muted-foreground mb-1 block">Ligne n° {idx + 1} · Type</Label>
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
                        {item.lineType === 'discount' ? 'Remise unitaire' : 'Prix unit.'} {priceLabel}
                      </Label>
                      <Input
                        type="number"
                        min={item.lineType === 'discount' ? 0.01 : 0}
                        max={1000000000}
                        step="0.01"
                        value={item.lineType === 'discount' ? Math.abs(item.unitPrice) : item.unitPrice}
                        onChange={(e) => updateItem(idx, 'unitPrice', item.lineType === 'discount' ? -Math.abs(Number(e.target.value) || 0) : Number(e.target.value) || 0)}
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

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="inv-discount">Remise globale (%)</Label>
                  <Input id="inv-discount" type="number" min="0" max="100" step="any"
                    value={targetActive ? Number(effectiveDiscount.toFixed(5)) : globalDiscount}
                    onChange={e => { setTarget(''); setGlobalDiscount(Number(e.target.value)); }} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="inv-target">Total TTC souhaité (€)</Label>
                  <Input id="inv-target" inputMode="decimal" placeholder="Facultatif"
                    value={target} onChange={e => setTarget(e.target.value)} aria-invalid={targetInvalid} />
                </div>
              </div>
              {targetInvalid && <p role="alert" className="text-sm text-destructive">Indiquez un montant entre 0 et {formatCurrency(baseTtc)}, avec deux décimales au maximum.</p>}
              {hasLineDiscount && effectiveDiscount > 0 && <p role="status" className="text-xs text-muted-foreground">La remise globale s’applique après les remises par ligne.</p>}
              <div className="space-y-2">
                <Label htmlFor="inv-due">Date d’échéance</Label>
                <Input id="inv-due" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} required />
              </div>
              <div className="space-y-2 rounded-xl bg-[#f1f6fc] p-3 text-[#103b86]">
                <Label htmlFor="inv-notes">Notes de la facture</Label>
                <Textarea id="inv-notes" value={notes} onChange={e => setNotes(e.target.value)}
                  placeholder="Conditions de règlement ou observations" className="min-h-20 resize-y bg-white text-slate-800" rows={3} />
              </div>
            </div>
            <div className="space-y-2">
              {linesInvalid ? <p role="alert" className="text-sm text-destructive">Vérifiez les lignes et les remises par taux de TVA.</p> :
                <InvoiceSummary items={items} discount={effectiveDiscount} exempt={vatExempt} />}
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowInvoiceForm(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={loading || !clientId || items.length === 0 || linesInvalid || targetInvalid}>
              {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editingInvoiceId ? 'Mettre à jour' : 'Créer la facture'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
