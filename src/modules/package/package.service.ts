import { packageCollection, type Package } from "./package.model.ts";

const loadAllPackages = async():Promise<Package[]>=>{
  const cursor = packageCollection.find()
    return cursor.toArray()
}
export default {
    loadAllPackages
}
