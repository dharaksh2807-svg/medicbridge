-- Prevent concurrent duplicate catalogue identities even with different display names/codes.
-- Expression index is maintained in SQL because Prisma cannot express normalized indexes.
CREATE UNIQUE INDEX "Medicine_normalized_identity" ON "Medicine"
  (lower(btrim("genericName")), lower(btrim("strength")), lower(btrim("dosageForm")), lower(btrim("unitOfMeasure")));
