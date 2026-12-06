import { createApp } from './app';
import { env } from './config/env';
import { Database } from './database/db';

async function bootstrap() {
  try {
    await Database.initSchema();
    console.log('[DATABASE] SQLite database schema initialized successfully.');

    const app = createApp();
    const server = app.listen(env.PORT, () => {
      console.log(`[SERVER] Personal Career Tracker server running on port ${env.PORT} (${env.NODE_ENV})`);
    });

    const shutdown = () => {
      server.close((error) => {
        if (error) {
          console.error('[SERVER] Failed to close HTTP listener cleanly.');
          process.exitCode = 1;
        }
        void Database.close().then(() => {
          console.log('[SERVER] Shutdown complete.');
        }).catch(() => {
          console.error('[DATABASE] Failed to close SQLite cleanly.');
          process.exitCode = 1;
        });
      });
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (err) {
    console.error('[SERVER FAILURE] Failed to initialize server:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  bootstrap();
}
