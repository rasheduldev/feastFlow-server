import { MongoClient } from "mongodb";
import "dotenv/config";

const dbName = process.env.MONGODB_DB_NAME || "feastFlowDB";

const mongoUri =
  process.env.MONGODB_URI ||
  `mongodb://${process.env.DB_USER}:${process.env.DB_PASS}@ac-ymi5mug-shard-00-00.un2hjyf.mongodb.net:27017,ac-ymi5mug-shard-00-01.un2hjyf.mongodb.net:27017,ac-ymi5mug-shard-00-02.un2hjyf.mongodb.net:27017/?ssl=true&replicaSet=atlas-114eeu-shard-0&authSource=admin&appName=Cluster0`;

if (!process.env.MONGODB_URI && (!process.env.DB_USER || !process.env.DB_PASS)) {
  throw new Error(
    "Missing MongoDB configuration. Set MONGODB_URI, or set DB_USER and DB_PASS in api/.env.",
  );
}

const client = new MongoClient(mongoUri);

export async function connectToMongoDB() {
  await client.connect();
  console.log("Connected to MongoDB");
  return client;
}

export const db = client.db(dbName);

export async function disconnectFromMongoDB() {
  await client.close();
}
