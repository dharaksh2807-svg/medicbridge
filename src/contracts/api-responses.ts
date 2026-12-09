import { z } from "zod";

export const responsePaginationSchema = z
  .object({
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
  })
  .passthrough();

export function apiSuccessResponseSchema<T extends z.ZodType>(data: T) {
  return z
    .object({
      data,
      meta: z.object({ requestId: z.string() }).passthrough().optional(),
    })
    .passthrough();
}

export function paginatedResponseSchema<T extends z.ZodType>(item: T) {
  return z
    .object({
      data: z.array(item),
      pagination: responsePaginationSchema,
    })
    .passthrough();
}
