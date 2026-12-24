import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import { isRole } from "../constants/roles.js";
import { serializeId } from "../modules/user/user.model.js";
const betterAuthUrl = (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
const jwks = createRemoteJWKSet(new URL(`${betterAuthUrl}/api/auth/jwks`), {
    cacheMaxAge: 600_000,
});
export async function authenticate(req, res, next) {
    try {
        const authorization = req.headers.authorization;
        const token = authorization && authorization.startsWith("Bearer ")
            ? authorization.slice(7).trim()
            : null;
        if (!token) {
            res.status(401).json({ success: false, message: "Authentication required." });
            return;
        }
        let subject;
        try {
            const { payload } = await jwtVerify(token, jwks, {
                issuer: betterAuthUrl,
                audience: betterAuthUrl,
            });
            subject = payload.sub;
        }
        catch {
            res.status(401).json({ success: false, message: "Invalid or expired token." });
            return;
        }
        if (!subject) {
            res.status(401).json({ success: false, message: "Invalid token subject." });
            return;
        }
        // Always confirm role/status from the database; never rely on token claims alone.
        // Better Auth's MongoDB adapter stores the user id in `_id` (not a separate `id` field).
        const objectId = ObjectId.isValid(subject) ? new ObjectId(subject) : null;
        const user = await db.collection("user").findOne(objectId ? { $or: [{ _id: objectId }, { id: subject }] } : { id: subject }, { projection: { _id: 1, id: 1, name: 1, email: 1, role: 1, status: 1 } });
        if (!user) {
            res.status(401).json({ success: false, message: "Account not found." });
            return;
        }
        const role = isRole(user.role) ? user.role : "customer";
        if (role === "manager" && user.status === "inactive") {
            res.status(403).json({ success: false, message: "Manager account is inactive." });
            return;
        }
        req.authUser = {
            id: user.id || serializeId(user._id),
            role,
            email: user.email || "",
            name: user.name || "",
            status: user.status,
        };
        next();
    }
    catch (error) {
        console.error("[auth] Authentication failed", error);
        res.status(500).json({ success: false, message: "Authentication error." });
    }
}
