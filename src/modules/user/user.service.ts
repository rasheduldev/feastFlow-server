import { ObjectId } from "mongodb";

import { isRole, type Role } from "../../constants/roles.ts";
import { serializeId, userCollection, type PublicUser, type UserDoc } from "./user.model.ts";

const userProjection = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  phone: 1,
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

const updateUserRole = async (id: string, role: Role): Promise<boolean> => {
  const result = await userCollection.updateOne(userByIdFilter(id), { $set: { role } });
  return result.matchedCount > 0;
};

export default { listUsers, getUserById, updateUserRole };
