-- Additive migration: preserve every historical document and its original values.
ALTER TABLE "DevisItem" ADD COLUMN "lineType" TEXT NOT NULL DEFAULT 'service';
ALTER TABLE "InvoiceItem" ADD COLUMN "lineType" TEXT NOT NULL DEFAULT 'service';
-- Existing records are preserved; new or updated lines must respect the type.
ALTER TABLE "DevisItem" ADD CONSTRAINT "DevisItem_line_type_price_check"
  CHECK ("lineType" IN ('supply','labor','service','travel','discount')
    AND (("lineType" = 'discount' AND "unitPrice" < 0) OR ("lineType" <> 'discount' AND "unitPrice" >= 0))) NOT VALID;
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_line_type_price_check"
  CHECK ("lineType" IN ('supply','labor','service','travel','discount')
    AND (("lineType" = 'discount' AND "unitPrice" < 0) OR ("lineType" <> 'discount' AND "unitPrice" >= 0))) NOT VALID;
