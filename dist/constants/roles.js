export const ROLES = ["customer", "manager", "admin"];
export function isRole(value) {
    return typeof value === "string" && ROLES.includes(value);
}
