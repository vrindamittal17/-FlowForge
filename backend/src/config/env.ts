import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const required = (key: string, fallback?: string): string => {
  const v = process.env[key] ?? fallback;
  if (!v) throw new Error(`Missing required environment variable: ${key}`);
  return v;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT ?? 5000),
  mongoUri: required('MONGO_URI', 'mongodb://127.0.0.1:27017/flowforge_saas'),
  jwtSecret: required('JWT_SECRET', 'dev-only-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  clientUrl: process.env.CLIENT_URL ?? 'http://localhost:5173',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  emailProvider: (process.env.EMAIL_PROVIDER ?? 'resend').trim().toLowerCase(),
  emailFrom: process.env.EMAIL_FROM?.trim() ?? '',
  resendApiKey: process.env.RESEND_API_KEY?.trim() ?? '',
  gmailUser: process.env.GMAIL_USER?.trim() ?? '',
  // Google displays app passwords in groups; whitespace is ignored by SMTP.
  gmailAppPassword: (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, ''),
  devAutoVerify: process.env.DEV_AUTO_VERIFY === 'true',
};
