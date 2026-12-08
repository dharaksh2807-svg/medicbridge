import { z } from "zod";

export const transferStatusSchema = z.enum([
  "PROPOSED",
  "PENDING_APPROVAL",
  "RESERVED",
  "DISPATCHED",
  "IN_TRANSIT",
  "PARTIALLY_RECEIVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
  "EXCEPTION",
]);
export type TransferStatus = z.infer<typeof transferStatusSchema>;
