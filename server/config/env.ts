import 'dotenv/config';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  mongoUri: string;
  dbName: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigin: string;
}

export function getConfig(): AppConfig {
  const nodeEnv = (process.env.NODE_ENV ?? 'development').trim();
  const isProduction = nodeEnv === 'production';
  const port = Number(process.env.PORT ?? 3000);
  const mongoUri = (process.env.MONGODB_URI ?? '').trim();
  const dbName = (process.env.DB_NAME ?? 'medflow_updated').trim() || 'medflow_updated';
  const jwtSecret = (process.env.JWT_SECRET ?? '').trim() || 'medflow-dev-secret-change-in-production';
  const jwtExpiresIn = (process.env.JWT_EXPIRES_IN ?? '12h').trim() || '12h';
  const corsOrigin = (process.env.CORS_ORIGIN ?? '*').trim() || '*';

  if (isProduction && jwtSecret === 'medflow-dev-secret-change-in-production') {
    console.warn('[MedFlow Config] WARNING: JWT_SECRET is not set in production environment.');
  }

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    nodeEnv,
    isProduction,
    mongoUri,
    dbName,
    jwtSecret,
    jwtExpiresIn,
    corsOrigin,
  };
}

