import type { Request, Response } from "express";

import categoryService from "./category.service.ts";

const getAllCategories = async (req: Request, res: Response) => {
  const categories = await categoryService.listCategories({
    search: req.query.search ?? req.query.q,
  });
  res.json({ success: true, data: categories });
};

const createCategory = async (req: Request, res: Response) => {
  const result = await categoryService.createCategory(req.body ?? {});
  if (result.errors) {
    res.status(400).json({
      success: false,
      message: result.errors[0]?.message || "Invalid category details.",
      errors: result.errors,
    });
    return;
  }
  if (result.conflict) {
    res.status(409).json({ success: false, message: result.conflict });
    return;
  }
  res.status(201).json({
    success: true,
    data: result.category,
    message: "Category created successfully.",
  });
};

const updateCategory = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const result = await categoryService.updateCategory(id, req.body ?? {});
  if (result.notFound) {
    res.status(404).json({ success: false, message: "Category not found." });
    return;
  }
  if (result.errors) {
    res.status(400).json({
      success: false,
      message: result.errors[0]?.message || "Invalid category details.",
      errors: result.errors,
    });
    return;
  }
  if (result.conflict) {
    res.status(409).json({ success: false, message: result.conflict });
    return;
  }
  res.json({
    success: true,
    data: result.category,
    message: "Category updated successfully.",
  });
};

const deleteCategory = async (req: Request, res: Response) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const result = await categoryService.deleteCategory(id);
  if (result.notFound) {
    res.status(404).json({ success: false, message: "Category not found." });
    return;
  }
  res.json({ success: true, message: "Category deleted successfully." });
};

export default {
  getAllCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};
