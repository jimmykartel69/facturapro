-- Keep legacy documents nullable so old PDFs can fall back to company settings.
ALTER TABLE "Devis" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
