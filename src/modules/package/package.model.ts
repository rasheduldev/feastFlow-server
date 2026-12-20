
import { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";

export interface MenuItem {
  _id: string;
  name: string;
  image?: string;
  description?: string;
  foodCategory?: string;
}

export interface Package {
  _id?: string;
  managerId: string;
  name: string;
  slug?: string;
  description: string;
  categoryId?: string;
  categoryName?: string;
  image: string;
  images?: string[];
  pricePerPerson: number;
  minimumGuestCount: number;
  menuItems: MenuItem[];
  additionalInfo?: string;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export const packageCollection = db.collection<Package>('packages')
