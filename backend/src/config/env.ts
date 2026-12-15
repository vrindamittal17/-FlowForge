import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
const isVercelDeployment = Boolean(process.env.VERCEL) || Boolean(process.env.VERCEL_ENV);
const requireExplicitSecrets = isProd || isVercelDeployment;
const vercelOrigin = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '')}`
  : undefined;
const defaultClientUrl = vercelOrigin ?? 'http://localhost:5173';
const clientUrl = (process.env.CLIENT_URL ?? defaultClientUrl).replace(/\/+$/, '');

const required = (key: string, fallback?: string): string => {
  const value = process.env[key] ?? fallback;
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd,
  isVercel: isVercelDeployment,
  port: Number(process.env.PORT ?? 5000),
  // Do not silently fall back to a local database in a production deployment.
  mongoUri: required(
    'MONGO_URI',
    requireExplicitSecrets ? undefined : 'mongodb://127.0.0.1:27017/flowforge_saas'
  ),
  // Do not let the development JWT key become the production signing key.
  jwtSecret: required('JWT_SECRET', requireExplicitSecrets ? undefined : 'dev-only-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  clientUrl,
  corsOrigins: (process.env.CORS_ORIGINS ?? clientUrl)
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  emailProvider: (process.env.EMAIL_PROVIDER ?? 'resend').trim().toLowerCase(),
  emailFrom: process.env.EMAIL_FROM?.trim() ?? '',
  resendApiKey: process.env.RESEND_API_KEY?.trim() ?? '',
  gmailUser: process.env.GMAIL_USER?.trim() ?? '',
  // Google displays app passwords in groups; whitespace is ignored by SMTP.
  gmailAppPassword: (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, ''),
  // Optional for local/single-instance use; configure it in Vercel for
  // reliable room broadcasts across separately scaled function instances.
  redisUrl: process.env.REDIS_URL?.trim() ?? '',
  devAutoVerify: process.env.DEV_AUTO_VERIFY === 'true',
};
