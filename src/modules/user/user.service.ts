import { ObjectId } from "mongodb";

import { isRole, type Role } from "../../constants/roles.ts";
import { bookingCollection } from "../booking/booking.model.ts";
import { packageCollection } from "../package/package.model.ts";
import { serializeId, userCollection, type PublicUser, type UserDoc } from "./user.model.ts";

const userProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  phone: 1,
  address: 1,
  businessName: 1,
  businessDescription: 1,
  businessPhone: 1,
  businessAddress: 1,
  businessImage: 1,
  status: 1,
  createdAt: 1,
} as const;

function toPublicUser(user: UserDoc): PublicUser {
  const createdAt = user.createdAt ? new Date(user.createdAt) : null;
  return {
    id: user.id || serializeId(user._id),
    name: user.name || "Unnamed user",
    email: user.email || "",
    image: user.image ?? null,
    role: isRole(user.role) ? user.role : "customer",
    phone: user.phone ?? null,
    address: user.address ?? null,
    businessName: user.businessName ?? null,
    businessDescription: user.businessDescription ?? null,
    businessPhone: user.businessPhone ?? null,
    businessAddress: user.businessAddress ?? null,
    businessImage: user.businessImage ?? null,
    status: user.status || "active",
    createdAt: createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toISOString() : null,
  };
}

function userByIdFilter(id: string): Record<string, unknown> {
  // Better Auth's MongoDB adapter maps `id` to `_id`, so `_id` is the primary key.
  const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
  return objectId ? { $or: [{ _id: objectId }, { id }] } : { id };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const listUsers = async (query: { search?: string; role?: string }): Promise<PublicUser[]> => {
  const filter: Record<string, unknown> = {};
  const search = (query.search || "").trim();

  if (search) {
    const pattern = escapeRegex(search);
    filter.$or = [
      { name: { $regex: pattern, $options: "i" } },
      { email: { $regex: pattern, $options: "i" } },
    ];
  }
  if (query.role && isRole(query.role)) {
    filter.role = query.role;
  }

  const users = await userCollection
    .find(filter, { projection: userProjection })
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();

  return users.map(toPublicUser);
};

const getUserById = async (id: string): Promise<PublicUser | null> => {
  const user = await userCollection.findOne(userByIdFilter(id), {
    projection: userProjection,
  });
  return user ? toPublicUser(user) : null;
};

const updateUserRole = async (
  id: string,
  role: Role,
  extra?: { businessName?: string; businessPhone?: string },
): Promise<boolean> => {
  const updates: Record<string, unknown> = { role, updatedAt: new Date() };
  if (role === "manager") {
    updates.status = "active";
    if (typeof extra?.businessName === "string" && extra.businessName.trim()) {
      updates.businessName = extra.businessName.trim().slice(0, 120);
    }
    if (typeof extra?.businessPhone === "string" && extra.businessPhone.trim()) {
      updates.businessPhone = extra.businessPhone.trim().slice(0, 30);
    }
  }
  const result = await userCollection.updateOne(userByIdFilter(id), { $set: updates });
  return result.matchedCount > 0;
};

const updateUserStatus = async (
  id: string,
  status: "active" | "inactive",
): Promise<boolean> => {
  const result = await userCollection.updateOne(userByIdFilter(id), {
    $set: { status, updatedAt: new Date() },
  });
  return result.matchedCount > 0;
};

const getManagerDetails = async (id: string) => {
  const user = await getUserById(id);
  if (!user) return null;

  const managerId = user.id;
  const [packages, bookings] = await Promise.all([
    packageCollection
      .find(
        { managerId, isDeleted: { $ne: true } },
        {
          projection: {
            _id: 1,
            name: 1,
            categoryName: 1,
            pricePerPerson: 1,
            minimumGuestCount: 1,
            isActive: 1,
            createdAt: 1,
          },
        },
      )
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    bookingCollection
      .find(
        { managerId },
        {
          projection: {
            _id: 1,
            bookingNumber: 1,
            "packageSnapshot.name": 1,
            eventDate: 1,
            guestCount: 1,
            totalAmount: 1,
            status: 1,
            paymentStatus: 1,
          },
        },
      )
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
  ]);

  return {
    user,
    packages: packages.map((p) => ({
      id: serializeId(p._id),
      name: p.name,
      categoryName: p.categoryName,
      pricePerPerson: Number(p.pricePerPerson) || 0,
      minimumGuestCount: Number(p.minimumGuestCount) || 1,
      isActive: p.isActive !== false,
    })),
    bookings: bookings.map((b) => ({
      id: serializeId(b._id),
      bookingNumber: b.bookingNumber,
      packageName: b.packageSnapshot?.name || "",
      eventDate: b.eventDate instanceof Date ? b.eventDate.toISOString() : String(b.eventDate || ""),
      guestCount: Number(b.guestCount) || 0,
      totalAmount: Number(b.totalAmount) || 0,
      status: b.status,
      paymentStatus: b.paymentStatus || "unpaid",
    })),
  };
};

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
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

export type ProfileUpdateInput = {
  name?: unknown;
  image?: unknown;
  phone?: unknown;
  address?: unknown;
  businessName?: unknown;
  businessDescription?: unknown;
  businessPhone?: unknown;
  businessAddress?: unknown;
  businessImage?: unknown;
};

const updateMyProfile = async (
  id: string,
  role: Role,
  input: ProfileUpdateInput,
): Promise<{ user?: PublicUser; error?: string }> => {
  const name = trimmed(input.name);
  if (name.length < 2 || name.length > 100) {
    return { error: "Name must be between 2 and 100 characters." };
  }

  const image = trimmed(input.image);
  if (image.length > 500 || !isValidImageUrl(image)) {
    return { error: "Profile image must be a valid http(s) URL or relative path." };
  }

  const phone = trimmed(input.phone);
  if (phone.length > 30) {
    return { error: "Contact number must be 30 characters or less." };
  }

  const address = trimmed(input.address);
  if (address.length > 300) {
    return { error: "Address must be 300 characters or less." };
  }

  const updates: Record<string, unknown> = {
    name,
    image: image || null,
    phone: phone || null,
    address: address || null,
    updatedAt: new Date(),
  };

  if (role === "manager") {
    const businessName = trimmed(input.businessName);
    const businessDescription = trimmed(input.businessDescription);
    const businessPhone = trimmed(input.businessPhone);
    const businessAddress = trimmed(input.businessAddress);
    const businessImage = trimmed(input.businessImage);

    if (businessName.length > 120) {
      return { error: "Business name must be 120 characters or less." };
    }
    if (businessDescription.length > 1000) {
      return { error: "Business description must be 1000 characters or less." };
    }
    if (businessPhone.length > 30) {
      return { error: "Business contact number must be 30 characters or less." };
    }
    if (businessAddress.length > 300) {
      return { error: "Business address must be 300 characters or less." };
    }
    if (businessImage.length > 500 || !isValidImageUrl(businessImage)) {
      return { error: "Business image must be a valid http(s) URL or relative path." };
    }

    updates.businessName = businessName || null;
    updates.businessDescription = businessDescription || null;
    updates.businessPhone = businessPhone || null;
    updates.businessAddress = businessAddress || null;
    updates.businessImage = businessImage || null;
  }

  const result = await userCollection.updateOne(userByIdFilter(id), { $set: updates });
  if (result.matchedCount === 0) {
    return { error: "User account not found." };
  }

  const updated = await getUserById(id);
  return updated ? { user: updated } : { error: "User account not found." };
};

export default {
  listUsers,
  getUserById,
  updateUserRole,
  updateUserStatus,
  getManagerDetails,
  updateMyProfile,
};
