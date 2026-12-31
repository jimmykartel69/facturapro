export type Page = 'dashboard' | 'clients' | 'devis' | 'invoices' | 'payments' | 'document-settings' | 'settings';
export type DevisStatus = 'draft' | 'sent' | 'accepted' | 'refused' | 'converted';
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue' | 'cancelled';

// API response types matching the backend
export interface User {
  id: string;
  email: string;
  name: string;
  firstName: string;
  companyName?: string | null;
  [key: string]: unknown;
}

export interface Client {
  id: string;
  clientType?: 'consumer' | 'business' | null;
  name: string;
  company?: string | null;
  email: string;
  phone?: string | null;
  address?: string | null;
  addressComplement?: string | null;
  postalCode?: string | null;
  city?: string | null;
  siret?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientWithCounts extends Client {
  _count?: { devis: number; invoices: number };
}

export interface DevisItem {
  lineType?: 'supply' | 'labor' | 'service' | 'travel' | 'discount';
  id?: string;
  designation: string;
  description?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  tvaRate: number;
}

export interface Devis {
  paymentMethod?: string | null;
  signatureLocked?: boolean;
  siteReference?: string | null;
  id: string;
  number: string;
  clientId: string;
  status: DevisStatus;
  issueDate: string;
  validUntil: string;
  notes?: string | null;
  globalDiscount: number;
  targetTotalTtc?: number | null;
  showEarlyExecutionRequest?: boolean;
  client: Pick<Client, 'id' | 'name' | 'company'>;
  items: DevisItem[];
  createdAt: string;
}

export interface InvoiceItem {
  lineType?: 'supply' | 'labor' | 'service' | 'travel' | 'discount';
  id?: string;
  designation: string;
  description?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  tvaRate: number;
}

export interface Invoice {
  paymentMethod?: string | null;
  siteReference?: string | null;
  id: string;
  number: string;
  clientId: string;
  devisId?: string | null;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  notes?: string | null;
  globalDiscount: number;
  client: Pick<Client, 'id' | 'name' | 'company'>;
  devis?: { number: string } | null;
  archive?: { sha256: string; archivedAt: string } | null;
  items: InvoiceItem[];
  createdAt: string;
}

export interface RevenueOverviewData {
  year: number;
  currentYear: number;
  availableYears: number[];
  annualRevenue: number;
  paidInvoiceCount: number;
  monthlyRevenue: { month: string; revenue: number; cumulativeRevenue: number }[];
}

export interface DashboardData {
  currentMonthRevenue: number;
  devisCount: number;
  unpaidInvoices: number;
  unpaidAmount: number;
  activeClients: number;
  monthlyRevenue: { month: string; revenue: number }[];
  revenueOverview: RevenueOverviewData;
  recentInvoices: DashboardInvoicePreview[];
  recentDevis: DashboardDevisPreview[];
}

export interface DashboardInvoicePreview {
  id: string;
  number: string;
  status: InvoiceStatus;
  client: Pick<Client, 'name' | 'company'>;
  totalTtc: number;
}

export interface DashboardDevisPreview {
  id: string;
  number: string;
  status: DevisStatus;
  client: Pick<Client, 'name' | 'company'>;
  totalTtc: number;
}

export interface Settings {
  id: string;
  email: string;
  name: string;
  firstName: string;
  companyName?: string | null;
  legalForm?: string | null;
  siret?: string | null;
  tvaNumber?: string | null;
  rcsNumber?: string | null;
  socialCapital?: string | null;
  address?: string | null;
  addressComplement?: string | null;
  postalCode?: string | null;
  city?: string | null;
  phone?: string | null;
  professionalEmail?: string | null;
  website?: string | null;
  directorName?: string | null;
  directorTitle?: string | null;
  logoBase64?: string | null;
  logoMimeType?: string | null;
  accentColor: string;
  customNotes: string;
  paymentTerms: string;
  latePenaltyRate: number;
  earlyDiscount?: number | null;
  earlyDiscountDays?: number | null;
  devisPrefix: string;
  invoicePrefix: string;
  nextDevisNumber: number;
  nextInvoiceNumber: number;
  iban?: string | null;
  bic?: string | null;
  bankName?: string | null;
  accountHolder?: string | null;

  depositEnabled?: boolean;
  depositThreshold?: number;
  depositRate?: number;
  quotePaymentText?: string;
  invoicePaymentText?: string;
  paymentMethod?: string;
  vatRegime?: 'unspecified' | 'franchise' | 'standard';
  vatExemptionText?: string;
  showCgv?: boolean;
  cgvDeliveryMode?: 'annex' | 'qr';
  customCgvB2c?: string | null;
  customCgvB2b?: string | null;
  mediatorName?: string | null;
  mediatorAddress?: string | null;
  mediatorWebsite?: string | null;
  insuranceEnabled?: boolean;
  insurerName?: string | null;
  insurancePolicyNumber?: string | null;
  insuranceActivities?: string | null;
  insuranceCoverageArea?: string | null;

  [key: string]: unknown;
}
