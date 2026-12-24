import { ObjectId } from "mongodb";
import { db } from "../../config/db.js";
export const userCollection = db.collection("user");
export function serializeId(value) {
    if (typeof value === "string")
        return value;
    if (value && typeof value === "object" && "toString" in value) {
        return value.toString();
    }
    return String(value ?? "");
}
