import { Router } from "express";
import packageController from "./package.controller.ts";

export const packageRouter = Router() 
packageRouter.get('/', packageController.getAllPackages)