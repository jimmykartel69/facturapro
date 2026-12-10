export type QuoteDeletionState = { status: string; signatureLocked?: boolean; number: string };
export function needsQuoteDeletionConfirmation(quote: Pick<QuoteDeletionState,'status'|'signatureLocked'>): boolean {
  return quote.signatureLocked === true || quote.status === 'accepted';
}
export function quoteDeletionError(quote: QuoteDeletionState, confirmation: unknown): string | null {
  if (quote.status === 'converted') return 'Un devis converti en facture ne peut pas être supprimé.';
  if (needsQuoteDeletionConfirmation(quote) && confirmation !== quote.number)
    return 'Confirmez la suppression en saisissant exactement le numéro du devis.';
  return null;
}
