'use client';

import { Toolbar, DocumentRows, DocumentSummary } from './list-view';
import { useShallow } from 'zustand/react/shallow';

import { useState } from 'react';
import {
  Plus,
  Eye,
  Pencil,
  Trash2,
  FileText,
  Loader2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { needsQuoteDeletionConfirmation } from '@/lib/quote-deletion';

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
import type { Devis } from '@/lib/types';
import { useAppStore } from '@/lib/store';

const statusFilters: { label: string; value: string }[] = [
  { label: 'Tous', value: '' },
  { label: 'Brouillon', value: 'draft' },
  { label: 'Envoyé', value: 'sent' },
  { label: 'Accepté', value: 'accepted' },
  { label: 'Refusé', value: 'refused' },
  { label: 'Converti', value: 'converted' },
];

export function DevisList() {
  const {
    selectedDevisId,
    setSelectedDevisId,
    setShowDevisForm,
    setEditingDevisId,
    deleteDevis,
  } = useAppStore(useShallow(s => ({ selectedDevisId: s.selectedDevisId, setSelectedDevisId: s.setSelectedDevisId, setShowDevisForm: s.setShowDevisForm, setEditingDevisId: s.setEditingDevisId, deleteDevis: s.deleteDevis })));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort,setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteConfirmation,setDeleteConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const deferredSearch = useDebouncedSearch(search);
  const params = new URLSearchParams({ sort, page: String(page), search: deferredSearch, status: statusFilter });
  const query = useApiQuery<{ devis: Devis[]; pagination: { hasNext: boolean } }>(`/api/devis?${params}`);
  const devis = query.data?.devis ?? [];
  const selectedForDeletion = devis.find(d=>d.id===deleteId);
  const confirmDeletion = !!selectedForDeletion && needsQuoteDeletionConfirmation(selectedForDeletion);

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    const err = await deleteDevis(deleteId, deleteConfirmation);
    setDeleting(false);
    if (err) alert(err);
    else setDeleteId(null);
  };


  return (
    <div className="mx-auto max-w-[1660px] space-y-4 sm:space-y-5">
      <ListFeedback error={query.error} pending={query.isFetching} retry={() => { void query.refetch(); }} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Devis</h2>
          <p className="text-muted-foreground text-sm">Montants TTC des documents de cette page</p>
        </div>
        <Button onClick={() => { setShowDevisForm(true); }} size="sm">
          <Plus className="w-4 h-4 mr-1.5" />
          Nouveau devis
        </Button>
      </div>

      {query.data && <DocumentSummary bills={false} rows={devis}/>}
      <Toolbar kind="devis" search={search} change={value=>{setSearch(value);setPage(1)}} sort={sort} order={value=>{setSort(value);setPage(1)}}>
        {statusFilters.map(f=><Button key={f.value} variant={statusFilter===f.value?'default':'outline'} size="sm"
          aria-pressed={statusFilter===f.value} className="rounded-full text-xs" onClick={()=>{setStatusFilter(f.value);setPage(1)}}>{f.label}</Button>)}
      </Toolbar>

      {query.data && devis.length===0 ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-8 text-sm">
          <FileText className="text-primary"/>Aucun devis trouvé
          {(search||statusFilter) && <Button variant="outline" onClick={()=>{setSearch('');setStatusFilter('');setPage(1)}}>Effacer les filtres</Button>}
        </CardContent></Card>
      ) : query.data && <DocumentRows<Devis> bills={false} rows={devis} show={setSelectedDevisId} actions={d=><>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDevisId(d.id === selectedDevisId ? null : d.id)} title="Voir">
                              <Eye className="w-4 h-4" />
                            </Button>
                            {d.status !== 'converted' && !d.signatureLocked && (
                              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingDevisId(d.id)} title="Modifier">
                                <Pencil className="w-4 h-4" />
                              </Button>
                            )}
                            {d.status !== 'converted' && <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600" onClick={() => {setDeleteConfirmation('');setDeleteId(d.id);}} title="Supprimer">
                              <Trash2 className="w-4 h-4" />
                            </Button>}
      </>}/>}
      {(page>1 || query.data?.pagination.hasNext) && <ListPagination page={page} hasNext={query.data?.pagination.hasNext ?? false} onChange={setPage} />}
      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce devis ?</AlertDialogTitle>
            <AlertDialogDescription>{confirmDeletion ? 'Cette suppression définitive retire le devis, son PDF archivé et sa preuve de signature éventuelle. Le lien de signature cessera de fonctionner. Conservez une copie avant de continuer.' : 'Cette action est irréversible.'}</AlertDialogDescription>
          </AlertDialogHeader>
          {confirmDeletion && <div className="space-y-2"><label htmlFor="confirm-quote-list" className="text-sm">Saisissez {selectedForDeletion?.number} pour confirmer.</label><Input id="confirm-quote-list" value={deleteConfirmation} onChange={e=>setDeleteConfirmation(e.target.value)} autoComplete="off" /></div>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting || !selectedForDeletion || (confirmDeletion && deleteConfirmation !== selectedForDeletion.number)} className="bg-red-600 hover:bg-red-700">
              {deleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
