import { ObjectId } from "mongodb";

import { db } from "../../config/db.ts";

export interface MenuItem {
  name: string;
  image?: string;
  description?: string;
  foodCategory: string;
}

export interface PackageDoc {
  _id?: ObjectId | string;
  managerId: string;
  name: string;
  slug: string;
  description: string;
  categoryName: string;
  categoryId?: string;
  image: string;
  images?: string[];
  pricePerPerson: number;
  minimumGuestCount: number;
  menuItems: MenuItem[];
  additionalInfo?: string;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type PublicPackage = {
  id: string;
  managerId: string;
  name: string;
  slug: string;
  description: string;
  categoryName: string;
  categoryId?: string;
  image: string;
  images: string[];
  pricePerPerson: number;
  minimumGuestCount: number;
  menuItems: MenuItem[];
  additionalInfo: string;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};

export const packageCollection = db.collection<PackageDoc>("packages");

export function serializeId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) {
    return (value as { toString(): string }).toString();
  }
  return String(value ?? "");
}
