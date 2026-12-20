import { MongoClient } from 'mongodb';
import 'dotenv/config';
const client = new MongoClient(`mongodb://${process.env.DB_USER}:${process.env.DB_PASS}@ac-ymi5mug-shard-00-00.un2hjyf.mongodb.net:27017,ac-ymi5mug-shard-00-01.un2hjyf.mongodb.net:27017,ac-ymi5mug-shard-00-02.un2hjyf.mongodb.net:27017/?ssl=true&replicaSet=atlas-114eeu-shard-0&authSource=admin`);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}
export const db = client.db('feastFlowDB')
// Call this only when your application terminates
export async function disconnectFromMongoDB() {
  await client.close();
}