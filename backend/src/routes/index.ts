import { FastifyInstance } from 'fastify';
import { registerDoorUpdatesWs } from '../ws/doorUpdates';
import authRoutes from './auth.routes';
import userRoutes from './user.routes';
import doorRoutes from './door.routes';

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  registerDoorUpdatesWs(app);

  app.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
  }));

  await app.register(authRoutes, { prefix: '' });
  await app.register(userRoutes, { prefix: '' });
  await app.register(doorRoutes, { prefix: '' });
}
