import type { Request, Response } from "express"
import packageService from "./package.service.ts"


 const getAllPackages = async(req:Request,res:Response)=>{
    const packages = await packageService.loadAllPackages()
    res.send({data: packages})
}

export default {
    getAllPackages
}