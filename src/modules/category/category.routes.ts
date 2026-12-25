import { Router } from "express";

import { authenticate } from "../../middlewares/auth.ts";
import { authorize } from "../../middlewares/authorize.ts";
import categoryController from "./category.controller.ts";

export const categoryRouter = Router();

categoryRouter.get("/", categoryController.getAllCategories);
categoryRouter.post("/", authenticate, authorize("admin"), categoryController.createCategory);
categoryRouter.patch("/:id", authenticate, authorize("admin"), categoryController.updateCategory);
categoryRouter.delete("/:id", authenticate, authorize("admin"), categoryController.deleteCategory);
