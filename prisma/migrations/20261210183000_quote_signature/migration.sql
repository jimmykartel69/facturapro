ALTER TABLE "Devis" ADD COLUMN "signatureLocked" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "DevisSignature" (
  "id" TEXT NOT NULL, "devisId" TEXT NOT NULL, "tokenHash" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL, "documentPdf" BYTEA NOT NULL, "documentHash" TEXT NOT NULL,
  "documentNumber" TEXT NOT NULL, "companyName" TEXT NOT NULL,
  "cgvVersion" TEXT, "cgvContent" TEXT, "signedAt" TIMESTAMP(3),
  "signerName" TEXT, "signerRole" TEXT, "userAgent" TEXT, "receiptPdf" BYTEA,
  CONSTRAINT "DevisSignature_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DevisSignature_devisId_fkey" FOREIGN KEY ("devisId") REFERENCES "Devis"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DevisSignature_devisId_key" ON "DevisSignature"("devisId");
CREATE UNIQUE INDEX "DevisSignature_tokenHash_key" ON "DevisSignature"("tokenHash");
