import { packageCollection } from "../package/package.model.ts";
import {
  byIdFilter,
  categoryCollection,
  serializeId,
  type CategoryDoc,
  type PublicCategory,
} from "./category.model.ts";

export type CategoryInput = {
  name?: unknown;
  description?: unknown;
  image?: unknown;
  icon?: unknown;
  isActive?: unknown;
};

export type ValidationError = { field: string; message: string };

function trimmed(value: unknown): string {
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

function isValidImageUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith("/")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function toPublicCategory(doc: CategoryDoc, packageCount = 0): PublicCategory {
  const createdAt = doc.createdAt ? new Date(doc.createdAt) : null;
  const updatedAt = doc.updatedAt ? new Date(doc.updatedAt) : null;
  return {
    id: serializeId(doc._id),
    name: doc.name || "",
    slug: doc.slug || "",
    description: doc.description || "",
    image: doc.image || "",
    icon: doc.icon || "utensils",
    isActive: doc.isActive !== false,
    packageCount,
    createdAt: createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toISOString() : null,
    updatedAt: updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt.toISOString() : null,
  };
}

function validateInput(input: CategoryInput): {
  errors: ValidationError[];
  data?: {
    name: string;
    slug: string;
    description: string;
    image: string;
    icon: string;
    isActive: boolean;
  };
} {
  const errors: ValidationError[] = [];
  const name = trimmed(input.name);
  const description = trimmed(input.description);
  const image = trimmed(input.image);
  const icon = trimmed(input.icon) || "utensils";
  const isActive = typeof input.isActive === "boolean" ? input.isActive : true;

  if (name.length < 2 || name.length > 80) {
    errors.push({ field: "name", message: "Category name must be between 2 and 80 characters." });
  }
  if (description.length < 10 || description.length > 500) {
    errors.push({
      field: "description",
      message: "Description must be between 10 and 500 characters.",
    });
  }
  if (image.length > 500 || !isValidImageUrl(image)) {
    errors.push({
      field: "image",
      message: "Image must be a valid http(s) URL or relative path.",
    });
  }

  if (errors.length > 0) return { errors };
  return {
    errors: [],
    data: {
      name,
      slug: slugify(name),
      description,
      image,
      icon,
      isActive,
    },
  };
}

const listCategories = async (query: { search?: unknown } = {}): Promise<PublicCategory[]> => {
  const search = trimmed(query.search);
  const filter: Record<string, unknown> = {};
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = { $regex: escaped, $options: "i" };
    filter.$or = [{ name: regex }, { description: regex }];
  }

  const [docs, counts] = await Promise.all([
    categoryCollection.find(filter).sort({ name: 1 }).toArray(),
    packageCollection
      .aggregate<{ _id: string; count: number }>([
        { $match: { isDeleted: { $ne: true } } },
        { $group: { _id: { $toLower: "$categoryName" }, count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const countMap = new Map(counts.map((c) => [c._id, c.count]));
  return docs.map((doc) => toPublicCategory(doc, countMap.get(doc.name.toLowerCase()) || 0));
};

const createCategory = async (
  input: CategoryInput,
): Promise<{ category?: PublicCategory; errors?: ValidationError[]; conflict?: string }> => {
  const validated = validateInput(input);
  if (!validated.data || validated.errors.length > 0) {
    return { errors: validated.errors };
  }

  const existing = await categoryCollection.findOne({
    slug: validated.data.slug,
  });
  if (existing) {
    return { conflict: "A category with this name already exists." };
  }

  const now = new Date();
  const doc: CategoryDoc = {
    ...validated.data,
    createdAt: now,
    updatedAt: now,
  };
  const result = await categoryCollection.insertOne(doc);
  return { category: toPublicCategory({ ...doc, _id: result.insertedId }, 0) };
};

const updateCategory = async (
  id: string,
  input: CategoryInput,
): Promise<{
  category?: PublicCategory;
  errors?: ValidationError[];
  notFound?: boolean;
  conflict?: string;
}> => {
  const existing = await categoryCollection.findOne(byIdFilter(id));
  if (!existing) return { notFound: true };

  const validated = validateInput({
    name: input.name ?? existing.name,
    description: input.description ?? existing.description,
    image: input.image ?? existing.image,
    icon: input.icon ?? existing.icon,
    isActive: typeof input.isActive === "boolean" ? input.isActive : existing.isActive,
  });
  if (!validated.data || validated.errors.length > 0) {
    return { errors: validated.errors };
  }

  const duplicate = await categoryCollection.findOne({
    slug: validated.data.slug,
    _id: { $ne: existing._id },
  });
  if (duplicate) {
    return { conflict: "Another category with this name already exists." };
  }

  await categoryCollection.updateOne(
    { _id: existing._id },
    { $set: { ...validated.data, updatedAt: new Date() } },
  );
  const updated = await categoryCollection.findOne({ _id: existing._id });
  return { category: updated ? toPublicCategory(updated) : undefined };
};

const deleteCategory = async (id: string): Promise<{ deleted?: boolean; notFound?: boolean }> => {
  const existing = await categoryCollection.findOne(byIdFilter(id));
  if (!existing) return { notFound: true };
  await categoryCollection.deleteOne({ _id: existing._id });
  return { deleted: true };
};

export default {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};
