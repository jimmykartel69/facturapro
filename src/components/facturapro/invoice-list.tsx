'use client';

import { Toolbar, DocumentRows, DocumentSummary } from './list-view';
import { useShallow } from 'zustand/react/shallow';

import { useState } from 'react';
import {
  Plus,
  Eye,
  Pencil,
  Trash2,
  Receipt,
  Loader2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';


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
import { useApiQuery, useDebouncedSearch } from '@/hooks/use-api-query';
import { ListFeedback, ListPagination } from './list-feedback';
import type { Invoice } from '@/lib/types';
import { useAppStore } from '@/lib/store';

const statusFilters: { label: string; value: string }[] = [
  { label: 'Toutes', value: '' },
  { label: 'Brouillon', value: 'draft' },
  { label: 'Envoyée', value: 'sent' },
  { label: 'Payée', value: 'paid' },
  { label: 'En retard', value: 'overdue' },
  { label: 'Annulée', value: 'cancelled' },
];

export function InvoiceList() {
  const {
    selectedInvoiceId,
    setSelectedInvoiceId,
    setShowInvoiceForm,
    setEditingInvoiceId,
    deleteInvoice,
  } = useAppStore(useShallow(s => ({ selectedInvoiceId: s.selectedInvoiceId, setSelectedInvoiceId: s.setSelectedInvoiceId, setShowInvoiceForm: s.setShowInvoiceForm, setEditingInvoiceId: s.setEditingInvoiceId, deleteInvoice: s.deleteInvoice })));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort,setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deferredSearch = useDebouncedSearch(search);
  const params = new URLSearchParams({ sort, page: String(page), search: deferredSearch, status: statusFilter });
  const query = useApiQuery<{ invoices: Invoice[]; pagination: { hasNext: boolean } }>(`/api/invoices?${params}`);
  const invoices = query.data?.invoices ?? [];

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    const err = await deleteInvoice(deleteId);
    setDeleting(false);
    if (err) alert(err);
    else setDeleteId(null);
  };


  return (
    <div className="mx-auto max-w-[1660px] space-y-4 sm:space-y-5">
      <ListFeedback error={query.error} pending={query.isFetching} retry={() => { void query.refetch(); }} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Factures</h2>
          <p className="text-muted-foreground text-sm">Montants TTC des documents de cette page</p>
        </div>
        <Button onClick={() => { setShowInvoiceForm(true); }} size="sm">
          <Plus className="w-4 h-4 mr-1.5" />
          Nouvelle facture
        </Button>
      </div>

      {query.data && <DocumentSummary bills={true} rows={invoices}/>}
      <Toolbar kind="invoice" search={search} change={value=>{setSearch(value);setPage(1)}} sort={sort} order={value=>{setSort(value);setPage(1)}}>
        {statusFilters.map(f=><Button key={f.value} variant={statusFilter===f.value?'default':'outline'} size="sm"
          aria-pressed={statusFilter===f.value} className="rounded-full text-xs" onClick={()=>{setStatusFilter(f.value);setPage(1)}}>{f.label}</Button>)}
      </Toolbar>

      {query.data && invoices.length===0 ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-8 text-sm">
          <Receipt className="text-primary"/>Aucune facture trouvée
          {(search||statusFilter) && <Button variant="outline" onClick={()=>{setSearch('');setStatusFilter('');setPage(1)}}>Effacer les filtres</Button>}
        </CardContent></Card>
      ) : query.data && <DocumentRows<Invoice> bills={true} rows={invoices} show={setSelectedInvoiceId} actions={inv=><>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedInvoiceId(inv.id === selectedInvoiceId ? null : inv.id)} title="Voir">
                              <Eye className="w-4 h-4" />
                            </Button>
                            {inv.status !== 'paid' && inv.status !== 'cancelled' && (
                              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingInvoiceId(inv.id)} title="Modifier">
                                <Pencil className="w-4 h-4" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600" onClick={() => setDeleteId(inv.id)} title="Supprimer">
                              <Trash2 className="w-4 h-4" />
                            </Button>
      </>}/>}
      {(page>1 || query.data?.pagination.hasNext) && <ListPagination page={page} hasNext={query.data?.pagination.hasNext ?? false} onChange={setPage} />}
      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette facture ?</AlertDialogTitle>
            <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting} className="bg-red-600 hover:bg-red-700">
              {deleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
