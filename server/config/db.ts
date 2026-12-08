import mongoose from 'mongoose';
import { getConfig } from './env.ts';

let listenersAttached = false;

export class DatabaseConnectionError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.name = 'DatabaseConnectionError';
    this.status = status;
  }
}

export function getDatabaseStatus(): {
  connected: boolean;
  readyState: number;
  stateLabel: string;
  dbName: string | null;
} {
  const readyState = mongoose.connection.readyState;
  const labels: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    connected: readyState === 1,
    readyState,
    stateLabel: labels[readyState] ?? 'unknown',
    dbName: mongoose.connection.name || null,
  };
}

export function assertDatabaseConnected(): void {
  if (mongoose.connection.readyState !== 1) {
    throw new DatabaseConnectionError(
      'Database connection is unavailable. Ensure MONGODB_URI is configured and MongoDB Atlas is reachable.',
      503,
    );
  }
}

export async function connectDatabase(overrideDbName?: string): Promise<typeof mongoose> {
  const config = getConfig();
  const targetDbName = (overrideDbName ?? config.dbName).trim();

  if (!config.mongoUri) {
    throw new DatabaseConnectionError(
      'MONGODB_URI is not configured. Set MONGODB_URI in your .env file before starting the server.',
      503,
    );
  }

  if (!targetDbName) {
    throw new DatabaseConnectionError(
      'DB_NAME is not configured. Set DB_NAME in your .env file before connecting.',
      503,
    );
  }

  if (mongoose.connection.readyState === 1) {
    if (mongoose.connection.name !== targetDbName) {
      throw new DatabaseConnectionError(
        `MongoDB connection is active on "${mongoose.connection.name}", expected "${targetDbName}".`,
        503,
      );
    }
    return mongoose;
  }

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('error', (err) => {
      console.error('[MedFlow MongoDB] Connection error:', err.message);
    });
    mongoose.connection.on('disconnected', () => {
      console.warn('[MedFlow MongoDB] Disconnected from MongoDB.');
    });
    mongoose.connection.on('reconnected', () => {
      console.log('[MedFlow MongoDB] Reconnected to MongoDB.');
    });
  }

  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(config.mongoUri, {
      dbName: targetDbName,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    });
    if (mongoose.connection.name !== targetDbName) {
      await mongoose.disconnect();
      throw new DatabaseConnectionError(
        `Connected database "${mongoose.connection.name}" does not match DB_NAME "${targetDbName}".`,
        503,
      );
    }
    console.log(`[MedFlow MongoDB] Connected to database "${mongoose.connection.name}".`);
    return mongoose;
  } catch (err) {
    if (err instanceof DatabaseConnectionError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new DatabaseConnectionError(
      `Failed to connect to MongoDB: ${message}`,
      503,
    );
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

