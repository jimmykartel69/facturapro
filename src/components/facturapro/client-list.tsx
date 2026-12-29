'use client';

import { Toolbar, ContactsSummary } from './list-view';
import { useShallow } from 'zustand/react/shallow';

import { useState } from 'react';
import {
  Plus,
  Building2,
  Mail,
  Phone,
  MapPin,
  MoreHorizontal,
  Pencil,
  Trash2,
  Eye,
  Loader2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';


import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import type { ClientWithCounts } from '@/lib/types';
import { useAppStore } from '@/lib/store';
import { formatDate } from '@/lib/helpers';

export function ClientList() {
  const {
    selectedClientId,
    setSelectedClientId,
    setShowClientForm,
    setEditingClientId,
    deleteClient,
  } = useAppStore(useShallow(s => ({ selectedClientId: s.selectedClientId, setSelectedClientId: s.setSelectedClientId, setShowClientForm: s.setShowClientForm, setEditingClientId: s.setEditingClientId, deleteClient: s.deleteClient })));
  const [search, setSearch] = useState('');
  const [sort,setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deferredSearch = useDebouncedSearch(search);
  const params = new URLSearchParams({ sort, page: String(page), search: deferredSearch });
  const query = useApiQuery<{ clients: ClientWithCounts[]; pagination: { hasNext: boolean } }>(`/api/clients?${params}`);
  const clients = query.data?.clients ?? [];

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    const err = await deleteClient(deleteId);
    setDeleting(false);
    if (err) {
      alert(err);
    } else {
      setDeleteId(null);
    }
  };


  return (
    <div className="mx-auto max-w-[1660px] space-y-4 sm:space-y-5">
      <ListFeedback error={query.error} pending={query.isFetching} retry={() => { void query.refetch(); }} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Clients</h2>
          <p className="text-muted-foreground text-sm">Répertoire et coordonnées</p>
        </div>
        <Button onClick={() => { setShowClientForm(true); }} size="sm">
          <Plus className="w-4 h-4 mr-1.5" />
          Nouveau client
        </Button>
      </div>

      {query.data && <ContactsSummary rows={clients}/>}
      <Toolbar kind="client" search={search} change={value=>{setSearch(value);setPage(1)}} sort={sort} order={value=>{setSort(value);setPage(1)}}/>
      {!query.data ? null : clients.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Building2 className="w-12 h-12 text-muted-foreground/40 mb-4" />
            <p className="text-muted-foreground">Aucun client trouvé</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => setShowClientForm(true)}>
              <Plus className="w-4 h-4 mr-1.5" />
              Ajouter un client
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {clients.map((client) => (
            <Card
              key={client.id}
              className={`min-w-0 py-0 transition cursor-pointer hover:border-primary/40 ${
                selectedClientId === client.id ? 'ring-2 ring-[#1a1a2e]' : 'hover:shadow-md'
              }`}
              onClick={() => setSelectedClientId(client.id === selectedClientId ? null : client.id)}
            >
              <CardContent className="flex h-full flex-col p-5">
                <div className="flex items-start justify-between mb-3">
                  <span aria-hidden className="mr-3 flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sm font-bold text-sky-800">{client.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</span>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-sm truncate"><button className="max-w-full truncate text-left hover:text-primary" onClick={e=>{e.stopPropagation();setSelectedClientId(client.id)}}>{client.name}</button></h3>
                    {client.company && (
                      <p className="text-xs text-muted-foreground truncate">{client.company}</p>
                    )}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" aria-label={"Actions pour "+client.name} className="h-8 w-8 flex-shrink-0">
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelectedClientId(client.id); }}>
                        <Eye className="w-4 h-4 mr-2" />
                        Voir les détails
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingClientId(client.id); }}>
                        <Pencil className="w-4 h-4 mr-2" />
                        Modifier
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={(e) => { e.stopPropagation(); setDeleteId(client.id); }}
                        className="text-red-600"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Supprimer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="flex-1 space-y-2 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 flex-shrink-0" />
                    <a className="truncate hover:text-primary hover:underline" onClick={e=>e.stopPropagation()} href={'mailto:'+encodeURIComponent(client.email).replace('%40','@')}>{client.email}</a>
                  </div>
                  {client.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                      <a className="hover:text-primary hover:underline" onClick={e=>e.stopPropagation()} href={'tel:'+client.phone.replace(/[^+0-9]/g,'')}>{client.phone}</a>
                    </div>
                  )}
                  {(client.city || client.postalCode) && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">
                        {[client.postalCode, client.city].filter(Boolean).join(' ')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 mt-3 pt-3 border-t">
                  <div className="flex w-full flex-wrap items-center gap-2 text-xs">
                    {client._count && <><span className="rounded-full bg-sky-50 px-2 py-1 text-sky-800">{client._count.devis} devis</span>
                    <span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-800">{client._count.invoices} facture{client._count.invoices>1?'s':''}</span></>}
                    <span className="ml-auto text-muted-foreground">Depuis le {formatDate(client.createdAt)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {(page>1 || query.data?.pagination.hasNext) && <ListPagination page={page} hasNext={query.data?.pagination.hasNext ?? false} onChange={setPage} />}
      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce client ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Tous les devis et factures associés seront également supprimés.
            </AlertDialogDescription>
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
