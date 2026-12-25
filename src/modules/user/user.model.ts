import { ObjectId } from "mongodb";

import { db } from "../../config/db.ts";
import type { Role } from "../../constants/roles.ts";

export interface UserDoc {
  _id?: ObjectId;
  id?: string;
  name?: string;
  email?: string;
  image?: string | null;
  role?: string;
  phone?: string | null;
  address?: string | null;
  businessName?: string | null;
  businessDescription?: string | null;
  businessPhone?: string | null;
  businessAddress?: string | null;
  businessImage?: string | null;
  status?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  phone: string | null;
  address: string | null;
  businessName: string | null;
  businessDescription: string | null;
  businessPhone: string | null;
  businessAddress: string | null;
  businessImage: string | null;
  status: string;
  createdAt: string | null;
};

export const userCollection = db.collection<UserDoc>("user");

export function serializeId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) {
    return (value as { toString(): string }).toString();
  }
  return String(value ?? "");
}
