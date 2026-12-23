import { Router } from "express";

import { authenticate } from "../../middlewares/auth.ts";
import { authorize } from "../../middlewares/authorize.ts";
import packageController from "./package.controller.ts";

export const packageRouter = Router();

packageRouter.get("/", packageController.getAllPackages);
packageRouter.get("/mine", authenticate, authorize("manager"), packageController.getMyPackages);
packageRouter.get("/:id", packageController.getPackage);
packageRouter.post("/", authenticate, authorize("manager"), packageController.createPackage);
packageRouter.patch("/:id", authenticate, authorize("manager"), packageController.updatePackage);
packageRouter.delete("/:id", authenticate, authorize("manager"), packageController.deletePackage);
