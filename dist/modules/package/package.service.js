import { ObjectId } from "mongodb";
import { db } from "../../config/db.js";
import { userCollection, serializeId as serializeUserId } from "../user/user.model.js";
import { packageCollection, serializeId } from "./package.model.js";
function asTrimmedString(value) {
    return typeof value === "string" ? value.trim() : "";
}
function slugify(value) {
    return value
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
}
function toPublicPackage(doc) {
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
        images: Array.isArray(doc.images) ? doc.images.filter((v) => typeof v === "string") : [],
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
function parseMenuItems(value) {
    if (!Array.isArray(value)) {
        return { items: [], errors: [{ field: "menuItems", message: "At least one menu item is required." }] };
    }
    const items = [];
    const errors = [];
    value.forEach((raw, index) => {
        const item = (raw && typeof raw === "object" ? raw : {});
        const name = asTrimmedString(item.name);
        const description = asTrimmedString(item.description);
        const foodCategory = asTrimmedString(item.foodCategory);
        const image = asTrimmedString(item.image);
        const prefix = `menuItems.${index}`;
        if (!name)
            errors.push({ field: `${prefix}.name`, message: `Menu item ${index + 1}: name is required.` });
        if (!description)
            errors.push({ field: `${prefix}.description`, message: `Menu item ${index + 1}: description is required.` });
        if (!foodCategory)
            errors.push({ field: `${prefix}.foodCategory`, message: `Menu item ${index + 1}: food category is required.` });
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
export function validatePackageInput(input) {
    const errors = [];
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
    if (!name)
        errors.push({ field: "name", message: "Package name is required." });
    else if (name.length < 3)
        errors.push({ field: "name", message: "Package name must be at least 3 characters." });
    else if (name.length > 120)
        errors.push({ field: "name", message: "Package name must be 120 characters or less." });
    if (!description)
        errors.push({ field: "description", message: "Description is required." });
    else if (description.length < 20)
        errors.push({ field: "description", message: "Description must be at least 20 characters." });
    if (!categoryName)
        errors.push({ field: "categoryName", message: "Category is required." });
    if (!image)
        errors.push({ field: "image", message: "Package image URL is required." });
    else if (!/^https?:\/\/.+/i.test(image))
        errors.push({ field: "image", message: "Image must be a valid URL (http/https)." });
    if (!Number.isFinite(pricePerPerson) || pricePerPerson <= 0) {
        errors.push({ field: "pricePerPerson", message: "Price per person must be a number greater than 0." });
    }
    else if (pricePerPerson > 1000000) {
        errors.push({ field: "pricePerPerson", message: "Price per person is too large." });
    }
    if (!Number.isFinite(minimumGuestCount) || !Number.isInteger(minimumGuestCount) || minimumGuestCount < 1) {
        errors.push({ field: "minimumGuestCount", message: "Minimum guest count must be a whole number of at least 1." });
    }
    else if (minimumGuestCount > 100000) {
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
    if (errors.length > 0)
        return { errors };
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
function byIdFilter(id) {
    const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
    return objectId ? { $or: [{ _id: objectId }, { _id: id }] } : { _id: id };
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function parsePositiveNumber(value) {
    if (typeof value !== "string" && typeof value !== "number")
        return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0)
        return null;
    return n;
}
const loadAllPackages = async () => {
    const docs = await packageCollection
        .find({ isDeleted: { $ne: true } })
        .sort({ createdAt: -1 })
        .toArray();
    return docs.map(toPublicPackage);
};
const listPublicPackages = async (query) => {
    const search = asTrimmedString(query.search);
    const category = asTrimmedString(query.category);
    const minPrice = parsePositiveNumber(query.minPrice);
    const maxPrice = parsePositiveNumber(query.maxPrice);
    const sortRaw = asTrimmedString(query.sort);
    const sort = sortRaw === "price_asc" ? 1 : sortRaw === "price_desc" ? -1 : 0;
    const page = Math.max(1, Math.floor(parsePositiveNumber(query.page) || 1));
    const limit = Math.min(24, Math.max(1, Math.floor(parsePositiveNumber(query.limit) || 9)));
    const skip = (page - 1) * limit;
    const baseFilter = { isDeleted: { $ne: true }, isActive: { $ne: false } };
    const filter = { ...baseFilter };
    if (search) {
        filter.name = { $regex: escapeRegex(search), $options: "i" };
    }
    if (category && category.toLowerCase() !== "all") {
        filter.categoryName = category;
    }
    if (minPrice !== null || maxPrice !== null) {
        const priceFilter = {};
        if (minPrice !== null)
            priceFilter.$gte = minPrice;
        if (maxPrice !== null)
            priceFilter.$lte = maxPrice;
        filter.pricePerPerson = priceFilter;
    }
    const sortSpec = sort === 0 ? { createdAt: -1 } : { pricePerPerson: sort, createdAt: -1 };
    const [docs, total, categoriesRaw, rangeAgg] = await Promise.all([
        packageCollection.find(filter).sort(sortSpec).skip(skip).limit(limit).toArray(),
        packageCollection.countDocuments(filter),
        packageCollection.distinct("categoryName", baseFilter),
        packageCollection
            .aggregate([
            { $match: baseFilter },
            { $group: { _id: null, min: { $min: "$pricePerPerson" }, max: { $max: "$pricePerPerson" } } },
        ])
            .toArray(),
    ]);
    const categories = categoriesRaw
        .filter((v) => typeof v === "string" && v.trim().length > 0)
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
const getPublicPackageById = async (id) => {
    const doc = await packageCollection.findOne({ ...byIdFilter(id), isDeleted: { $ne: true } });
    if (!doc)
        return null;
    const pkg = toPublicPackage(doc);
    let manager = null;
    const managerId = pkg.managerId;
    if (managerId) {
        const objectId = ObjectId.isValid(managerId) ? new ObjectId(managerId) : null;
        const userFilter = objectId ? { $or: [{ _id: objectId }, { id: managerId }] } : { id: managerId };
        const user = await userCollection.findOne(userFilter, {
            projection: { _id: 1, id: 1, name: 1, image: 1, phone: 1 },
        });
        if (user) {
            manager = {
                id: user.id || serializeUserId(user._id),
                name: user.name || "Catering Manager",
                image: user.image ?? null,
                phone: user.phone ?? null,
            };
        }
    }
    return { ...pkg, manager };
};
const listPackagesByManager = async (managerId) => {
    const docs = await packageCollection
        .find({ managerId, isDeleted: { $ne: true } })
        .sort({ createdAt: -1 })
        .toArray();
    return docs.map(toPublicPackage);
};
const getPackageById = async (id) => {
    const doc = await packageCollection.findOne(byIdFilter(id));
    return doc ? toPublicPackage(doc) : null;
};
const createPackage = async (managerId, input) => {
    const validated = validatePackageInput(input);
    if (!validated.data || validated.errors.length > 0)
        return { errors: validated.errors };
    const now = new Date();
    const doc = {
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
const updatePackage = async (id, managerId, input) => {
    const existing = await packageCollection.findOne(byIdFilter(id));
    if (!existing || existing.isDeleted)
        return { notFound: true };
    if (existing.managerId !== managerId)
        return { forbidden: true };
    const validated = validatePackageInput(input);
    if (!validated.data || validated.errors.length > 0)
        return { errors: validated.errors };
    const update = {
        ...validated.data,
        additionalInfo: validated.data.additionalInfo || "",
        updatedAt: new Date(),
    };
    await packageCollection.updateOne({ _id: existing._id }, { $set: update });
    const updated = await packageCollection.findOne({ _id: existing._id });
    return { package: updated ? toPublicPackage(updated) : undefined };
};
const deletePackage = async (id, managerId) => {
    const existing = await packageCollection.findOne(byIdFilter(id));
    if (!existing || existing.isDeleted)
        return { notFound: true };
    if (existing.managerId !== managerId)
        return { forbidden: true };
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
    await packageCollection.updateOne({ _id: existing._id }, { $set: { isDeleted: true, isActive: false, updatedAt: new Date() } });
    return { deleted: true };
};
export default {
    loadAllPackages,
    listPublicPackages,
    listPackagesByManager,
    getPublicPackageById,
    getPackageById,
    createPackage,
    updatePackage,
    deletePackage,
};
