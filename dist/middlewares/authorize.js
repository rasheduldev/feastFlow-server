export function authorize(...roles) {
    return (req, res, next) => {
        if (!req.authUser) {
            res.status(401).json({ success: false, message: "Authentication required." });
            return;
        }
        if (!roles.includes(req.authUser.role)) {
            res.status(403).json({ success: false, message: "You do not have permission for this action." });
            return;
        }
        next();
    };
}
