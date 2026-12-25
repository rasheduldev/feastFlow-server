import type { Request, Response } from "express";

import packageService, { type ValidationError } from "./package.service.ts";

function getAuthUserId(req: Request): string | null {
  return req.authUser?.id || null;
}

function sendValidationErrors(res: Response, errors: ValidationError[]) {
  res.status(400).json({
    success: false,
    message: errors[0]?.message || "Invalid package data.",
    errors,
  });
}

const getAllPackages = async (req: Request, res: Response) => {
  const result = await packageService.listPublicPackages({
    search: req.query.search ?? req.query.q,
    category: req.query.category,
    minPrice: req.query.minPrice,
    maxPrice: req.query.maxPrice,
    sort: req.query.sort,
    page: req.query.page,
    limit: req.query.limit,
    summary: req.query.summary,
  });
  res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  res.json({ success: true, data: result.items, meta: result.meta });
};

const getMyPackages = async (req: Request, res: Response) => {
  const managerId = getAuthUserId(req);
  if (!managerId) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }
  const packages = await packageService.listPackagesByManager(managerId);
  res.json({ success: true, data: packages });
};

const getPackage = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const pkg = await packageService.getPublicPackageById(id);
  if (!pkg || pkg.isDeleted || !pkg.isActive) {
    res.status(404).json({ success: false, message: "Package not found." });
    return;
  }
  res.json({ success: true, data: pkg });
};

const createPackage = async (req: Request, res: Response) => {
  const managerId = getAuthUserId(req);
  if (!managerId) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  const result = await packageService.createPackage(managerId, req.body ?? {});
  if (result.errors) {
    sendValidationErrors(res, result.errors);
    return;
  }

  res.status(201).json({ success: true, data: result.package, message: "Package created successfully." });
};

const updatePackage = async (req: Request, res: Response) => {
  const managerId = getAuthUserId(req);
  if (!managerId) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  const id = typeof req.params.id === "string" ? req.params.id : "";
  const result = await packageService.updatePackage(id, managerId, req.body ?? {});

  if (result.errors) {
    sendValidationErrors(res, result.errors);
    return;
  }
  if (result.notFound) {
    res.status(404).json({ success: false, message: "Package not found." });
    return;
  }
  if (result.forbidden) {
    res.status(403).json({ success: false, message: "You can only update your own packages." });
    return;
  }

  res.json({ success: true, data: result.package, message: "Package updated successfully." });
};

const deletePackage = async (req: Request, res: Response) => {
  const managerId = getAuthUserId(req);
  if (!managerId) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  const id = typeof req.params.id === "string" ? req.params.id : "";
  const result = await packageService.deletePackage(id, managerId);

  if (result.notFound) {
    res.status(404).json({ success: false, message: "Package not found." });
    return;
  }
  if (result.forbidden) {
    res.status(403).json({ success: false, message: "You can only delete your own packages." });
    return;
  }
  if (result.blocked) {
    res.status(409).json({ success: false, message: result.message || "Package cannot be deleted." });
    return;
  }

  res.json({ success: true, message: "Package deleted successfully." });
};

const getAdminPackages = async (req: Request, res: Response) => {
  const result = await packageService.listAdminPackages({
    search: req.query.search ?? req.query.q,
    category: req.query.category,
    visibility: req.query.visibility,
    page: req.query.page,
    limit: req.query.limit,
  });
  res.json({ success: true, data: result.items, meta: result.meta });
};

const adminUpdatePackage = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const result = await packageService.adminUpdatePackage(id, (req.body ?? {}) as Record<string, unknown>);
  if (result.errors) {
    sendValidationErrors(res, result.errors);
    return;
  }
  if (result.notFound) {
    res.status(404).json({ success: false, message: "Package not found." });
    return;
  }
  res.json({ success: true, data: result.package, message: "Package updated successfully." });
};

const adminDeletePackage = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const result = await packageService.adminDeletePackage(id);
  if (result.notFound) {
    res.status(404).json({ success: false, message: "Package not found." });
    return;
  }
  res.json({ success: true, message: "Package removed from the platform." });
};

export default {
  getAllPackages,
  getMyPackages,
  getAdminPackages,
  getPackage,
  createPackage,
  updatePackage,
  deletePackage,
  adminUpdatePackage,
  adminDeletePackage,
};
