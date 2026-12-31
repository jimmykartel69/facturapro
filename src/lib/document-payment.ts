export const paymentOptions = ['Virement bancaire', 'Espèces'] as const;
export type DocumentPayment = typeof paymentOptions[number];

export function isDocumentPayment(value: unknown): value is DocumentPayment {
  return paymentOptions.some(option => option === value);
}

export function defaultPayment(value?: string | null): DocumentPayment {
  const name = value?.trim().toLowerCase();
  return name === 'espèces' || name === 'especes' ? 'Espèces' : 'Virement bancaire';
}

export function receiptMethod(value?: string | null) {
  return value === 'Virement bancaire' ? 'Virement' : value === 'Espèces' ? value : '';
}
