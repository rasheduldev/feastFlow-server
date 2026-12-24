import { Router } from "express";
import { authorize } from "../../middlewares/authorize.js";
import { authenticate } from "../../middlewares/auth.js";
import userController from "./user.controller.js";
export const userRouter = Router();
userRouter.use(authenticate);
userRouter.get("/", authorize("admin"), userController.listUsers);
userRouter.get("/:id", authorize("admin"), userController.getUser);
userRouter.patch("/:id/role", authorize("admin"), userController.updateRole);
