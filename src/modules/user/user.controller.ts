import type { Request, Response } from "express";

import { isRole } from "../../constants/roles.ts";
import userService from "./user.service.ts";

const listUsers = async (req: Request, res: Response) => {
  const qParam = req.query.q ?? req.query.search;
  const search = typeof qParam === "string" ? qParam : undefined;
  const role = typeof req.query.role === "string" ? req.query.role : undefined;
  const users = await userService.listUsers({ search, role });
  res.json({ success: true, data: users });
};

const getUser = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const user = await userService.getUserById(id);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found." });
    return;
  }
  res.json({ success: true, data: user });
};

const updateRole = async (req: Request, res: Response) => {
  const role = req.body?.role;
  if (!isRole(role)) {
    res.status(400).json({
      success: false,
      message: "Invalid role. Allowed roles: customer, manager, admin.",
    });
    return;
  }

  const id = typeof req.params.id === "string" ? req.params.id : "";
  const updated = await userService.updateUserRole(id, role, {
    businessName: req.body?.businessName,
    businessPhone: req.body?.businessPhone,
  });
  if (!updated) {
    res.status(404).json({ success: false, message: "User not found." });
    return;
  }

  res.json({ success: true, data: { id, role }, message: "User role updated." });
};

const updateStatus = async (req: Request, res: Response) => {
  const status = req.body?.status;
  if (status !== "active" && status !== "inactive") {
    res.status(400).json({
      success: false,
      message: "Invalid status. Allowed statuses: active, inactive.",
    });
    return;
  }

  const id = typeof req.params.id === "string" ? req.params.id : "";
  const updated = await userService.updateUserStatus(id, status);
  if (!updated) {
    res.status(404).json({ success: false, message: "Manager not found." });
    return;
  }

  res.json({
    success: true,
    data: { id, status },
    message: status === "active" ? "Manager account activated." : "Manager account deactivated.",
  });
};

const getManagerDetails = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const details = await userService.getManagerDetails(id);
  if (!details) {
    res.status(404).json({ success: false, message: "Manager not found." });
    return;
  }
  res.json({ success: true, data: details });
};

const getMyProfile = async (req: Request, res: Response) => {
  const user = await userService.getUserById(req.authUser!.id);
  if (!user) {
    res.status(404).json({ success: false, message: "Profile not found." });
    return;
  }
  res.json({ success: true, data: user });
};

const updateMyProfile = async (req: Request, res: Response) => {
  const result = await userService.updateMyProfile(
    req.authUser!.id,
    req.authUser!.role,
    req.body ?? {},
  );
  if (result.error) {
    const status = result.error === "User account not found." ? 404 : 400;
    res.status(status).json({ success: false, message: result.error });
    return;
  }
  res.json({
    success: true,
    data: result.user,
    message: "Profile updated successfully.",
  });
};

export default {
  listUsers,
  getUser,
  updateRole,
  updateStatus,
  getManagerDetails,
  getMyProfile,
  updateMyProfile,
};
