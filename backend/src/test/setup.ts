import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';

const TEST_DB = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27017/flowforge_test';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_DB;
process.env.JWT_SECRET = 'test-secret-only';
process.env.DEV_AUTO_VERIFY = 'false';
process.env.EMAIL_PROVIDER = 'console';
process.env.GMAIL_USER = '';
process.env.GMAIL_APP_PASSWORD = '';
process.env.RESEND_API_KEY = '';

beforeAll(async () => {
  await mongoose.connect(TEST_DB);
});

afterEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
