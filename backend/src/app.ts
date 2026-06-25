import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import { registerRoutes } from './routes';

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: process.env.NODE_ENV === 'production' ? 'info' : 'debug' },
    disableRequestLogging: true,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
    : ['http://localhost:5173', 'http://localhost:3005', 'http://127.0.0.1:5173', 'http://127.0.0.1:3005'];

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (process.env.NODE_ENV === 'development') {
        const allowedPrefixes = [
          'http://localhost:',
          'http://127.0.0.1:',
          'https://localhost:',
          'https://127.0.0.1:',
          'http://192.168.',
          'https://192.168.',
          'http://31.220.51.108:',
          'https://31.220.51.108:',
          'http://10.',
          'https://10.',
          'http://172.',
          'https://172.',
        ];
        if (allowedPrefixes.some((p) => origin.startsWith(p))) return cb(null, true);
      }
      if (corsOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  });

  await app.register(cookie, {
    secret: process.env.COOKIE_SECRET || process.env.JWT_SECRET || 'maglock-cookie-secret',
    parseOptions: {},
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET || 'maglock-jwt-secret',
    cookie: { cookieName: 'token', signed: false },
    sign: { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
  });

  await app.register(websocket);

  await registerRoutes(app);

  return app;
}
