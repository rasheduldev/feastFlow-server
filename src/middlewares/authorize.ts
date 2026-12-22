import type { NextFunction, Request, Response } from "express";

import type { Role } from "../constants/roles.ts";

export function authorize(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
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
