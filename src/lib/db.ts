import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/dwindle";

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

const globalAny = globalThis as unknown as { _mongoose?: Cache };
const cache: Cache = globalAny._mongoose ?? { conn: null, promise: null };
globalAny._mongoose = cache;

export async function connectDB() {
  if (cache.conn) return cache.conn;
  if (!cache.promise) {
    cache.promise = mongoose.connect(MONGODB_URI, { bufferCommands: false });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}
