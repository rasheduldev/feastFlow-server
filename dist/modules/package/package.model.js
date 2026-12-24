import { ObjectId } from "mongodb";
import { db } from "../../config/db.js";
export const packageCollection = db.collection("packages");
export function serializeId(value) {
    if (typeof value === "string")
        return value;
    if (value && typeof value === "object" && "toString" in value) {
        return value.toString();
    }
    return String(value ?? "");
}
