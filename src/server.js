import { env, validateEnv } from './config/env.js';
import { prisma } from './config/prisma.js';
import app from './app.js';
import { logger } from './utils/logger.js';

async function startServer() {
  validateEnv();

  const server = app.listen(env.port, () => {
    logger.info('Server started', {
      port: env.port,
      nodeEnv: env.nodeEnv,
      docsUrl: `http://localhost:${env.port}/api-docs`
    });
  });

  const shutdown = async (signal) => {
    logger.info('Graceful shutdown initiated', { signal });
    server.close(async () => {
      try {
        await prisma.$disconnect();
        logger.info('Database disconnected cleanly');
        process.exit(0);
      } catch (error) {
        logger.error('Error disconnecting database', { error: error.message });
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((error) => {
  logger.error('Failed to start server', { error: error.message });
  process.exit(1);
});
