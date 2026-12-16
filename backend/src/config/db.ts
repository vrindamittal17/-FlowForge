import mongoose from 'mongoose';
import { env } from './env';

let connectionPromise: Promise<void> | null = null;

/**
 * Reuse Mongoose's connection between requests in a warm Vercel Function.
 * The small pool limits Atlas connections when Vercel scales out.
 */
export async function connectDB(): Promise<void> {
  mongoose.set('strictQuery', true);

  if (mongoose.connection.readyState === 1) return;
  if (connectionPromise) return connectionPromise;

  connectionPromise = mongoose
    .connect(env.mongoUri, {
      maxPoolSize: 5,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 10_000,
    })
    .then(() => {
      console.log('[db] connected to configured MongoDB database');
    })
    .catch((err: unknown) => {
      connectionPromise = null;
      throw err;
    })
    .finally(() => {
      if (mongoose.connection.readyState === 1) connectionPromise = null;
    });

  return connectionPromise;
}
