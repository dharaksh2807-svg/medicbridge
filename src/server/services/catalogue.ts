import "server-only";
import { z } from "zod";
import * as schemas from "@/contracts/core";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin, requireScope } from "@/server/permissions/policy";
import {
  audit,
  exists,
  mutation,
  readSnapshot,
  type ServiceContext,
  type Tx,
} from "./context";
import { facilityDTO, medicineDTO, supplierDTO } from "./dto";

export async function listFacilities(
  ctx: ServiceContext,
  q: z.infer<typeof schemas.facilityListSchema>,
) {
  const admin = ctx.actor.roles.includes("PLATFORM_ADMIN");
  const where: Prisma.FacilityWhereInput = {
    status: q.status,
    type: q.type,
    AND: [
      admin
        ? {}
        : { OR: [{ status: "ACTIVE" }, { id: { in: ctx.actor.facilityIds } }] },
      q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: "insensitive" } },
              { name: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };
  return readSnapshot(ctx, async (tx) => ({
    data: (
      await tx.facility.findMany({
        where,
        orderBy: [{ code: "asc" }, { id: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      })
    ).map(facilityDTO),
    pagination: {
      page: q.page,
      pageSize: q.pageSize,
      total: await tx.facility.count({ where }),
    },
  }));
}
export async function getFacility(ctx: ServiceContext, id: string) {
  const f = exists(await ctx.db.facility.findUnique({ where: { id } }));
  if (f.status !== "ACTIVE") requireScope(ctx.actor, id);
  return facilityDTO(f);
}
export async function saveFacility(
  ctx: ServiceContext,
  body: unknown,
  id?: string,
) {
  requireAdmin(ctx.actor);
  const input = id
    ? schemas.facilityUpdateSchema.parse(body)
    : schemas.facilityCreateSchema.parse(body);
  const { reason } = input;
  const data = schemas.facilityFields
    .partial()
    .parse(
      Object.fromEntries(
        Object.entries(input).filter(
          ([k]) => !["reason", "idempotencyKey"].includes(k),
        ),
      ),
    );
  return mutation(
    ctx,
    id ? "FACILITY_UPDATE" : "FACILITY_CREATE",
    "Facility",
    input,
    id,
    async (tx, key) => {
      if (id) await tx.facility.update({ where: { id }, data });
      else
        await tx.facility.create({
          data: { ...schemas.facilityFields.parse(data), id: key },
        });
      await audit(
        tx,
        ctx,
        id ? "UPDATE" : "CREATE",
        "Facility",
        key,
        reason,
        key,
      );
    },
    async (tx, key) =>
      facilityDTO(exists(await tx.facility.findUnique({ where: { id: key } }))),
  );
}
export async function listMedicines(
  ctx: ServiceContext,
  q: z.infer<typeof schemas.medicineListSchema>,
) {
  const where: Prisma.MedicineWhereInput = {
    category: q.category,
    configuredCriticality: q.criticality,
    ...(q.q
      ? {
          OR: ["canonicalCode", "genericName", "displayName", "strength"].map(
            (field) => ({ [field]: { contains: q.q, mode: "insensitive" } }),
          ),
        }
      : {}),
  };
  return readSnapshot(ctx, async (tx) => ({
    data: (
      await tx.medicine.findMany({
        where,
        orderBy: [{ canonicalCode: "asc" }, { id: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      })
    ).map(medicineDTO),
    pagination: {
      page: q.page,
      pageSize: q.pageSize,
      total: await tx.medicine.count({ where }),
    },
  }));
}
export async function getMedicine(ctx: ServiceContext, id: string) {
  return medicineDTO(
    exists(await ctx.db.medicine.findUnique({ where: { id } })),
  );
}
export async function saveMedicine(
  ctx: ServiceContext,
  body: unknown,
  id?: string,
) {
  requireAdmin(ctx.actor);
  const input = id
    ? schemas.medicineUpdateSchema.parse(body)
    : schemas.medicineCreateSchema.parse(body);
  const { reason, criticality } = input;
  const fields = schemas.medicineFields
    .omit({ criticality: true })
    .partial()
    .parse(
      Object.fromEntries(
        Object.entries(input).filter(
          ([k]) => !["reason", "idempotencyKey", "criticality"].includes(k),
        ),
      ),
    );
  const data = { ...fields, configuredCriticality: criticality };
  return mutation(
    ctx,
    id ? "MEDICINE_UPDATE" : "MEDICINE_CREATE",
    "Medicine",
    input,
    id,
    async (tx, key) => {
      if (id) await tx.medicine.update({ where: { id }, data });
      else {
        const { criticality: c, ...rest } = schemas.medicineFields.parse({
          ...fields,
          criticality,
        });
        await tx.medicine.create({
          data: { ...rest, configuredCriticality: c, id: key },
        });
      }
      await audit(tx, ctx, id ? "UPDATE" : "CREATE", "Medicine", key, reason);
    },
    async (tx, key) =>
      medicineDTO(exists(await tx.medicine.findUnique({ where: { id: key } }))),
  );
}
async function supplier(tx: Tx, id: string) {
  return supplierDTO(
    exists(
      await tx.supplier.findUnique({
        where: { id },
        include: {
          supplierMedicine_supplier: { orderBy: { medicineId: "asc" } },
        },
      }),
    ),
  );
}
export async function getSupplier(ctx: ServiceContext, id: string) {
  return supplier(ctx.db, id);
}
export async function listSuppliers(
  ctx: ServiceContext,
  q: z.infer<typeof schemas.supplierListSchema>,
) {
  const where: Prisma.SupplierWhereInput = {
    status: q.status,
    ...(q.medicineId
      ? { supplierMedicine_supplier: { some: { medicineId: q.medicineId } } }
      : {}),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: "insensitive" } },
            { code: { contains: q.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  return readSnapshot(ctx, async (tx) => ({
    data: (
      await tx.supplier.findMany({
        where,
        include: {
          supplierMedicine_supplier: { orderBy: { medicineId: "asc" } },
        },
        orderBy: [{ code: "asc" }, { id: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      })
    ).map(supplierDTO),
    pagination: {
      page: q.page,
      pageSize: q.pageSize,
      total: await tx.supplier.count({ where }),
    },
  }));
}
export async function saveSupplier(
  ctx: ServiceContext,
  body: unknown,
  id?: string,
) {
  requireAdmin(ctx.actor);
  const input = id
    ? schemas.supplierUpdateSchema.parse(body)
    : schemas.supplierCreateSchema.parse(body);
  const { reason, medicines } = input;
  const data = schemas.supplierFields
    .omit({ medicines: true })
    .partial()
    .parse(
      Object.fromEntries(
        Object.entries(input).filter(
          ([k]) => !["reason", "idempotencyKey", "medicines"].includes(k),
        ),
      ),
    );
  return mutation(
    ctx,
    id ? "SUPPLIER_UPDATE" : "SUPPLIER_CREATE",
    "Supplier",
    input,
    id,
    async (tx, key) => {
      if (id) await tx.supplier.update({ where: { id }, data });
      else {
        const complete = schemas.supplierFields
          .omit({ medicines: true })
          .parse(data);
        await tx.supplier.create({ data: { ...complete, id: key } });
      }
      // Upsert supplied offers; omitted existing offers are retained for historical PO references.
      for (const m of medicines ?? [])
        await tx.supplierMedicine.upsert({
          where: {
            supplierId_medicineId: {
              supplierId: key,
              medicineId: m.medicineId,
            },
          },
          create: { ...m, supplierId: key },
          update: m,
        });
      await audit(tx, ctx, id ? "UPDATE" : "CREATE", "Supplier", key, reason);
    },
    supplier,
  );
}
