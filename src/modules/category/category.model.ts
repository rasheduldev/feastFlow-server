import { ObjectId, type Collection } from "mongodb";

import { db } from "../../config/db.ts";

export interface CategoryDoc {
  _id?: ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  icon: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type PublicCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  icon: string;
  isActive: boolean;
  packageCount: number;
  createdAt: string | null;
  updatedAt: string | null;
};

export const categoryCollection: Collection<CategoryDoc> = db.collection<CategoryDoc>("categories");

export function serializeId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) {
    return (value as { toString(): string }).toString();
  }
  return String(value ?? "");
}

export function byIdFilter(id: string) {
  const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
  return objectId ? { $or: [{ _id: objectId }, { id }] } : { id };
}
