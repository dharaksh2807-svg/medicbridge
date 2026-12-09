import { z } from "zod";
export const uuidSchema = z.uuid();
export const quantitySchema = z.number().int().min(0).max(2147483647);
export const positiveQuantitySchema = quantitySchema.positive();
export const paginationSchema = z.object({
  // Keep the largest offset within PostgreSQL/Prisma's signed Int range at pageSize=100.
  page: z.coerce.number().int().min(1).max(21474836).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ApiSuccess<T> = { data: T; meta?: { requestId: string } };
export type Paginated<T> = {
  data: T[];
  pagination: { page: number; pageSize: number; total: number };
};
export type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
};
export const reasonSchema = z.string().trim().min(1).max(1000);
export const idempotencyKeySchema = z.string().min(8).max(128);

export const scalarFactsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
