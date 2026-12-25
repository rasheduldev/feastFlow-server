import { ObjectId } from "mongodb";

import { db } from "../../config/db.ts";
import { userCollection, serializeId as serializeUserId } from "../user/user.model.ts";
import { packageCollection, serializeId, type MenuItem, type PackageDoc, type PublicPackage } from "./package.model.ts";

type PackageInput = {
  name: unknown;
  description: unknown;
  categoryName: unknown;
  categoryId?: unknown;
  image: unknown;
  images?: unknown;
  pricePerPerson: unknown;
  minimumGuestCount: unknown;
  menuItems: unknown;
  additionalInfo?: unknown;
  isActive?: unknown;
};

export type ValidationError = { field: string; message: string };

export type PublicPackageManager = {
  id: string;
  name: string;
  image: string | null;
  phone: string | null;
};

export type PublicPackageDetail = PublicPackage & {
  manager: PublicPackageManager | null;
};

export type PublicPackageListQuery = {
  search?: unknown;
  category?: unknown;
  minPrice?: unknown;
  maxPrice?: unknown;
  sort?: unknown;
  page?: unknown;
  limit?: unknown;
  summary?: unknown;
};

export type PublicPackageListResult = {
  items: PublicPackage[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    categories: string[];
    priceRange: { min: number; max: number };
  };
};

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function toPublicPackage(doc: PackageDoc): PublicPackage {
  const createdAt = doc.createdAt ? new Date(doc.createdAt) : null;
  const updatedAt = doc.updatedAt ? new Date(doc.updatedAt) : null;
  return {
    id: serializeId(doc._id),
    managerId: doc.managerId,
    name: doc.name || "",
    slug: doc.slug || "",
    description: doc.description || "",
    categoryName: doc.categoryName || "",
    categoryId: doc.categoryId || undefined,
    image: doc.image || "",
    images: Array.isArray(doc.images) ? doc.images.filter((v): v is string => typeof v === "string") : [],
    pricePerPerson: Number(doc.pricePerPerson) || 0,
    minimumGuestCount: Number(doc.minimumGuestCount) || 0,
    menuItems: Array.isArray(doc.menuItems)
      ? doc.menuItems.map((item) => ({
          name: item?.name || "",
          image: item?.image || "",
          description: item?.description || "",
          foodCategory: item?.foodCategory || "",
        }))
      : [],
    additionalInfo: doc.additionalInfo || "",
    isActive: doc.isActive !== false,
    isDeleted: doc.isDeleted === true,
    createdAt: createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toISOString() : null,
    updatedAt: updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt.toISOString() : null,
  };
}

function parseMenuItems(value: unknown): { items: MenuItem[]; errors: ValidationError[] } {
  if (!Array.isArray(value)) {
    return { items: [], errors: [{ field: "menuItems", message: "At least one menu item is required." }] };
  }

  const items: MenuItem[] = [];
  const errors: ValidationError[] = [];

  value.forEach((raw, index) => {
    const item = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const name = asTrimmedString(item.name);
    const description = asTrimmedString(item.description);
    const foodCategory = asTrimmedString(item.foodCategory);
    const image = asTrimmedString(item.image);
    const prefix = `menuItems.${index}`;

    if (!name) errors.push({ field: `${prefix}.name`, message: `Menu item ${index + 1}: name is required.` });
    if (!description) errors.push({ field: `${prefix}.description`, message: `Menu item ${index + 1}: description is required.` });
    if (!foodCategory) errors.push({ field: `${prefix}.foodCategory`, message: `Menu item ${index + 1}: food category is required.` });
    if (image && !/^https?:\/\/.+/i.test(image)) {
      errors.push({ field: `${prefix}.image`, message: `Menu item ${index + 1}: image must be a valid URL.` });
    }

    if (name || description || foodCategory || image) {
      items.push({ name, description, foodCategory, ...(image ? { image } : {}) });
    }
  });

  if (items.length === 0) {
    errors.push({ field: "menuItems", message: "At least one menu item is required." });
  }

  return { items, errors };
}

export function validatePackageInput(input: PackageInput): { errors: ValidationError[]; data?: Omit<PackageDoc, "_id" | "managerId" | "createdAt" | "updatedAt" | "slug" | "isDeleted"> & { slug: string } } {
  const errors: ValidationError[] = [];
  const name = asTrimmedString(input.name);
  const description = asTrimmedString(input.description);
  const categoryName = asTrimmedString(input.categoryName);
  const categoryId = asTrimmedString(input.categoryId);
  const image = asTrimmedString(input.image);
  const additionalInfo = asTrimmedString(input.additionalInfo);
  const priceRaw = input.pricePerPerson;
  const minGuestsRaw = input.minimumGuestCount;
  const pricePerPerson = typeof priceRaw === "number" ? priceRaw : Number(priceRaw);
  const minimumGuestCount = typeof minGuestsRaw === "number" ? minGuestsRaw : Number(minGuestsRaw);
  const isActive = typeof input.isActive === "boolean" ? input.isActive : true;

  if (!name) errors.push({ field: "name", message: "Package name is required." });
  else if (name.length < 3) errors.push({ field: "name", message: "Package name must be at least 3 characters." });
  else if (name.length > 120) errors.push({ field: "name", message: "Package name must be 120 characters or less." });

  if (!description) errors.push({ field: "description", message: "Description is required." });
  else if (description.length < 20) errors.push({ field: "description", message: "Description must be at least 20 characters." });

  if (!categoryName) errors.push({ field: "categoryName", message: "Category is required." });

  if (!image) errors.push({ field: "image", message: "Package image URL is required." });
  else if (!/^https?:\/\/.+/i.test(image)) errors.push({ field: "image", message: "Image must be a valid URL (http/https)." });

  if (!Number.isFinite(pricePerPerson) || pricePerPerson <= 0) {
    errors.push({ field: "pricePerPerson", message: "Price per person must be a number greater than 0." });
  } else if (pricePerPerson > 1000000) {
    errors.push({ field: "pricePerPerson", message: "Price per person is too large." });
  }

  if (!Number.isFinite(minimumGuestCount) || !Number.isInteger(minimumGuestCount) || minimumGuestCount < 1) {
    errors.push({ field: "minimumGuestCount", message: "Minimum guest count must be a whole number of at least 1." });
  } else if (minimumGuestCount > 100000) {
    errors.push({ field: "minimumGuestCount", message: "Minimum guest count is too large." });
  }

  const images = Array.isArray(input.images)
    ? input.images.map((v) => asTrimmedString(v)).filter(Boolean)
    : [];
  for (const url of images) {
    if (!/^https?:\/\/.+/i.test(url)) {
      errors.push({ field: "images", message: "All gallery image URLs must be valid http/https URLs." });
      break;
    }
  }

  const menu = parseMenuItems(input.menuItems);
  errors.push(...menu.errors);

  if (additionalInfo.length > 2000) {
    errors.push({ field: "additionalInfo", message: "Additional info must be 2000 characters or less." });
  }

  if (errors.length > 0) return { errors };

  return {
    errors: [],
    data: {
      name,
      slug: slugify(name) || `package-${Date.now()}`,
      description,
      categoryName,
      ...(categoryId ? { categoryId } : {}),
      image,
      images,
      pricePerPerson,
      minimumGuestCount,
      menuItems: menu.items,
      ...(additionalInfo ? { additionalInfo } : {}),
      isActive,
    },
  };
}

function byIdFilter(id: string): Record<string, unknown> {
  const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
  return objectId ? { $or: [{ _id: objectId }, { _id: id }] } : { _id: id };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePositiveNumber(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

const loadAllPackages = async (): Promise<PublicPackage[]> => {
  const docs = await packageCollection
    .find({ isDeleted: { $ne: true } })
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map(toPublicPackage);
};

const listPublicPackages = async (query: PublicPackageListQuery): Promise<PublicPackageListResult> => {
  const search = asTrimmedString(query.search);
  const category = asTrimmedString(query.category);
  const minPrice = parsePositiveNumber(query.minPrice);
  const maxPrice = parsePositiveNumber(query.maxPrice);
  const sortRaw = asTrimmedString(query.sort);
  const sort = sortRaw === "price_asc" ? 1 : sortRaw === "price_desc" ? -1 : 0;
  const page = Math.max(1, Math.floor(parsePositiveNumber(query.page) || 1));
  const limit = Math.min(24, Math.max(1, Math.floor(parsePositiveNumber(query.limit) || 9)));
  const skip = (page - 1) * limit;

  const baseFilter: Record<string, unknown> = { isDeleted: { $ne: true }, isActive: { $ne: false } };
  const filter: Record<string, unknown> = { ...baseFilter };

  if (search) {
    filter.name = { $regex: escapeRegex(search), $options: "i" };
  }
  if (category && category.toLowerCase() !== "all") {
    filter.categoryName = category;
  }
  if (minPrice !== null || maxPrice !== null) {
    const priceFilter: Record<string, number> = {};
    if (minPrice !== null) priceFilter.$gte = minPrice;
    if (maxPrice !== null) priceFilter.$lte = maxPrice;
    filter.pricePerPerson = priceFilter;
  }

  const sortSpec: Record<string, 1 | -1> = sort === 0 ? { createdAt: -1 } : { pricePerPerson: sort, createdAt: -1 };
  const isSummary = query.summary === "true" || query.summary === true;

  if (isSummary) {
    const docs = await packageCollection
      .find(filter, {
        projection: {
          _id: 1,
          managerId: 1,
          name: 1,
          slug: 1,
          description: 1,
          categoryName: 1,
          image: 1,
          pricePerPerson: 1,
          minimumGuestCount: 1,
        },
      })
      .sort(sortSpec)
      .skip(skip)
      .limit(limit)
      .toArray();

    return {
      items: docs.map(toPublicPackage),
      meta: {
        total: docs.length,
        page,
        limit,
        totalPages: 1,
        categories: [],
        priceRange: { min: 0, max: 0 },
      },
    };
  }

  const [docs, total, categoriesRaw, rangeAgg] = await Promise.all([
    packageCollection.find(filter).sort(sortSpec).skip(skip).limit(limit).toArray(),
    packageCollection.countDocuments(filter),
    packageCollection.distinct("categoryName", baseFilter),
    packageCollection
      .aggregate<{ _id: null; min: number; max: number }>([
        { $match: baseFilter },
        { $group: { _id: null, min: { $min: "$pricePerPerson" }, max: { $max: "$pricePerPerson" } } },
      ])
      .toArray(),
  ]);

  const categories = (categoriesRaw as unknown[])
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim())
    .sort((a, b) => a.localeCompare(b));

  const range = rangeAgg[0];
  return {
    items: docs.map(toPublicPackage),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      categories,
      priceRange: {
        min: range ? Number(range.min) || 0 : 0,
        max: range ? Number(range.max) || 0 : 0,
      },
    },
  };
};

const getPublicPackageById = async (id: string): Promise<PublicPackageDetail | null> => {
  const doc = await packageCollection.findOne({ ...byIdFilter(id), isDeleted: { $ne: true } });
  if (!doc) return null;
  const pkg = toPublicPackage(doc);

  let manager: PublicPackageManager | null = null;
  const managerId = pkg.managerId;
  if (managerId) {
    const objectId = ObjectId.isValid(managerId) ? new ObjectId(managerId) : null;
    const userFilter = objectId ? { $or: [{ _id: objectId }, { id: managerId }] } : { id: managerId };
    const user = await userCollection.findOne(userFilter as any, {
      projection: { _id: 1, id: 1, name: 1, image: 1, phone: 1 },
    });
    if (user) {
      manager = {
        id: user.id || serializeUserId(user._id),
        name: user.name || "Catering Manager",
        image: (user.image as string | null) ?? null,
        phone: (user.phone as string | null) ?? null,
      };
    }
  }

  return { ...pkg, manager };
};

const listPackagesByManager = async (managerId: string): Promise<PublicPackage[]> => {
  const docs = await packageCollection
    .find({ managerId, isDeleted: { $ne: true } })
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map(toPublicPackage);
};

const getPackageById = async (id: string): Promise<PublicPackage | null> => {
  const doc = await packageCollection.findOne(byIdFilter(id));
  return doc ? toPublicPackage(doc) : null;
};

const createPackage = async (managerId: string, input: PackageInput): Promise<{ package?: PublicPackage; errors?: ValidationError[] }> => {
  const validated = validatePackageInput(input);
  if (!validated.data || validated.errors.length > 0) return { errors: validated.errors };

  const now = new Date();
  const doc: PackageDoc = {
    ...validated.data,
    managerId,
    additionalInfo: validated.data.additionalInfo || "",
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };

  const result = await packageCollection.insertOne(doc);
  return { package: toPublicPackage({ ...doc, _id: result.insertedId }) };
};

const updatePackage = async (
  id: string,
  managerId: string,
  input: PackageInput,
): Promise<{ package?: PublicPackage; errors?: ValidationError[]; notFound?: boolean; forbidden?: boolean }> => {
  const existing = await packageCollection.findOne(byIdFilter(id));
  if (!existing || existing.isDeleted) return { notFound: true };
  if (existing.managerId !== managerId) return { forbidden: true };

  const validated = validatePackageInput(input);
  if (!validated.data || validated.errors.length > 0) return { errors: validated.errors };

  const update: Partial<PackageDoc> = {
    ...validated.data,
    additionalInfo: validated.data.additionalInfo || "",
    updatedAt: new Date(),
  };

  await packageCollection.updateOne({ _id: existing._id }, { $set: update });
  const updated = await packageCollection.findOne({ _id: existing._id });
  return { package: updated ? toPublicPackage(updated) : undefined };
};

const deletePackage = async (
  id: string,
  managerId: string,
): Promise<{ deleted?: boolean; notFound?: boolean; forbidden?: boolean; blocked?: boolean; message?: string }> => {
  const existing = await packageCollection.findOne(byIdFilter(id));
  if (!existing || existing.isDeleted) return { notFound: true };
  if (existing.managerId !== managerId) return { forbidden: true };

  // Preserve historical booking records: block hard delete when bookings exist.
  const bookingCount = await db.collection("bookings").countDocuments({
    $or: [{ packageId: id }, { packageId: serializeId(existing._id) }],
  });
  if (bookingCount > 0) {
    return {
      blocked: true,
      message: "This package has existing bookings and cannot be deleted. Historical booking records must be preserved.",
    };
  }

  // Soft delete so the record remains recoverable/auditable and safe for references.
  await packageCollection.updateOne(
    { _id: existing._id },
    { $set: { isDeleted: true, isActive: false, updatedAt: new Date() } },
  );
  return { deleted: true };
};

export type AdminPackageItem = PublicPackage & {
  managerName: string;
  managerEmail: string;
};

const listAdminPackages = async (query: {
  search?: unknown;
  category?: unknown;
  visibility?: unknown;
  page?: unknown;
  limit?: unknown;
}): Promise<{
  items: AdminPackageItem[];
  meta: { total: number; page: number; limit: number; totalPages: number; categories: string[] };
}> => {
  const pageNum = Math.max(1, Math.floor(Number(query.page) || 1));
  const limitNum = Math.min(50, Math.max(1, Math.floor(Number(query.limit) || 15)));
  const skip = (pageNum - 1) * limitNum;

  const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
  const category = asTrimmedString(query.category);
  if (category && category !== "all") {
    filter.categoryName = category;
  }

  const visibility = asTrimmedString(query.visibility);
  if (visibility === "active") filter.isActive = { $ne: false };
  else if (visibility === "hidden") filter.isActive = false;

  const search = asTrimmedString(query.search);
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = { $regex: escaped, $options: "i" };
    filter.$or = [{ name: regex }, { categoryName: regex }, { description: regex }];
  }

  const [docs, total, categoriesRaw] = await Promise.all([
    packageCollection.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).toArray(),
    packageCollection.countDocuments(filter),
    packageCollection.distinct("categoryName", { isDeleted: { $ne: true } }),
  ]);

  const managerIds = Array.from(new Set(docs.map((d) => d.managerId).filter(Boolean)));
  const managerObjectIds = managerIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const managers = managerIds.length
    ? await userCollection
        .find(
          managerObjectIds.length
            ? { $or: [{ _id: { $in: managerObjectIds } }, { id: { $in: managerIds } }] }
            : { id: { $in: managerIds } },
          { projection: { _id: 1, id: 1, name: 1, email: 1 } },
        )
        .toArray()
    : [];

  const managerMap = new Map<string, { name: string; email: string }>();
  for (const m of managers) {
    const info = {
      name: typeof m.name === "string" ? m.name : "Manager",
      email: typeof m.email === "string" ? m.email : "",
    };
    if (m._id) managerMap.set(serializeUserId(m._id), info);
    if (typeof m.id === "string") managerMap.set(m.id, info);
  }

  const items: AdminPackageItem[] = docs.map((doc) => {
    const base = toPublicPackage(doc);
    const mgr = managerMap.get(base.managerId);
    return {
      ...base,
      managerName: mgr?.name || "Catering Partner",
      managerEmail: mgr?.email || "",
    };
  });

  const categories = categoriesRaw
    .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    .sort((a, b) => a.localeCompare(b));

  return {
    items,
    meta: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
      categories,
    },
  };
};

const adminUpdatePackage = async (
  id: string,
  input: Record<string, unknown>,
): Promise<{ package?: PublicPackage; errors?: ValidationError[]; notFound?: boolean }> => {
  const existing = await packageCollection.findOne(byIdFilter(id));
  if (!existing || existing.isDeleted) return { notFound: true };

  // Allow visibility-only toggle without requiring full form payload.
  const keys = Object.keys(input);
  if (keys.length === 1 && typeof input.isActive === "boolean") {
    await packageCollection.updateOne(
      { _id: existing._id },
      { $set: { isActive: input.isActive, updatedAt: new Date() } },
    );
    const updated = await packageCollection.findOne({ _id: existing._id });
    return { package: updated ? toPublicPackage(updated) : undefined };
  }

  const merged: PackageInput = {
    name: input.name ?? existing.name,
    description: input.description ?? existing.description,
    categoryName: input.categoryName ?? existing.categoryName,
    categoryId: input.categoryId ?? existing.categoryId,
    image: input.image ?? existing.image,
    images: input.images ?? existing.images,
    pricePerPerson: input.pricePerPerson ?? existing.pricePerPerson,
    minimumGuestCount: input.minimumGuestCount ?? existing.minimumGuestCount,
    menuItems: input.menuItems ?? existing.menuItems,
    additionalInfo: input.additionalInfo ?? existing.additionalInfo,
    isActive: typeof input.isActive === "boolean" ? input.isActive : existing.isActive,
  };

  const validated = validatePackageInput(merged);
  if (!validated.data || validated.errors.length > 0) return { errors: validated.errors };

  await packageCollection.updateOne(
    { _id: existing._id },
    {
      $set: {
        ...validated.data,
        additionalInfo: validated.data.additionalInfo || "",
        updatedAt: new Date(),
      },
    },
  );
  const updated = await packageCollection.findOne({ _id: existing._id });
  return { package: updated ? toPublicPackage(updated) : undefined };
};

const adminDeletePackage = async (
  id: string,
): Promise<{ deleted?: boolean; notFound?: boolean }> => {
  const existing = await packageCollection.findOne(byIdFilter(id));
  if (!existing || existing.isDeleted) return { notFound: true };

  // Soft delete preserves historical booking references and snapshots.
  await packageCollection.updateOne(
    { _id: existing._id },
    { $set: { isDeleted: true, isActive: false, updatedAt: new Date() } },
  );
  return { deleted: true };
};

export default {
  loadAllPackages,
  listPublicPackages,
  listPackagesByManager,
  listAdminPackages,
  getPublicPackageById,
  getPackageById,
  createPackage,
  updatePackage,
  deletePackage,
  adminUpdatePackage,
  adminDeletePackage,
};
