import { createApp } from './app';
import { env } from './config/env';
import { Database } from './database/db';

async function bootstrap() {
  try {
    await Database.initSchema();
    console.log('[DATABASE] SQLite database schema initialized successfully.');

    const app = createApp();
    app.listen(env.PORT, () => {
      console.log(`[SERVER] Personal Career Tracker server running on port ${env.PORT} (${env.NODE_ENV})`);
    });
  } catch (err) {
    console.error('[SERVER FAILURE] Failed to initialize server:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  bootstrap();
}
