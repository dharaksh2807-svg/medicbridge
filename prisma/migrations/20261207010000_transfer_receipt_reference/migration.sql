-- Independent delivery identity prevents a repeated physical receipt with a new request key.
-- Nullable references preserve existing append-only events; lifecycle enum is unchanged.
ALTER TABLE "TransferEvent" ADD COLUMN "receiptReference" TEXT;
CREATE UNIQUE INDEX "TransferEvent_transferId_receiptReference_key"
ON "TransferEvent"("transferId", "receiptReference");
