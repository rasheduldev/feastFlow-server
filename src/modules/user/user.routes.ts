import { Router } from "express";

import { authorize } from "../../middlewares/authorize.ts";
import { authenticate } from "../../middlewares/auth.ts";
import userController from "./user.controller.ts";

export const userRouter = Router();

userRouter.use(authenticate);
userRouter.get("/me", userController.getMyProfile);
userRouter.patch("/me", userController.updateMyProfile);
userRouter.get("/", authorize("admin"), userController.listUsers);
userRouter.get("/:id/manager-details", authorize("admin"), userController.getManagerDetails);
userRouter.get("/:id", authorize("admin"), userController.getUser);
userRouter.patch("/:id/role", authorize("admin"), userController.updateRole);
userRouter.patch("/:id/status", authorize("admin"), userController.updateStatus);
