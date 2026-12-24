import { ObjectId } from "mongodb";
import { isRole } from "../../constants/roles.js";
import { serializeId, userCollection } from "./user.model.js";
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
};
function toPublicUser(user) {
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
function userByIdFilter(id) {
    // Better Auth's MongoDB adapter maps `id` to `_id`, so `_id` is the primary key.
    const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
    return objectId ? { $or: [{ _id: objectId }, { id }] } : { id };
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
const listUsers = async (query) => {
    const filter = {};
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
const getUserById = async (id) => {
    const user = await userCollection.findOne(userByIdFilter(id), {
        projection: userProjection,
    });
    return user ? toPublicUser(user) : null;
};
const updateUserRole = async (id, role) => {
    const result = await userCollection.updateOne(userByIdFilter(id), { $set: { role } });
    return result.matchedCount > 0;
};
export default { listUsers, getUserById, updateUserRole };
