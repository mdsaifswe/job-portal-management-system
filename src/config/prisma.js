import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__jobPortalPrisma ??
  new PrismaClient({
    log: env.nodeEnv === 'development' ? ['warn', 'error'] : ['error']
  });

if (!env.isProduction) {
  globalForPrisma.__jobPortalPrisma = prisma;
}
