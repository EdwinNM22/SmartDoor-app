import { FastifyInstance } from 'fastify';
import { createUser, listUsers, getUser, updateUser } from '../controllers/user.controller';
import { authenticate } from '../middlewares/auth';
import { createValidator } from '../middlewares/validation';
import {
  createUserSchema,
  createUserJsonSchema,
  updateUserSchema,
  updateUserJsonSchema,
} from '../schemas/user.schema';

export default async function (server: FastifyInstance) {
  server.post(
    '/users/create',
    {
      schema: { body: createUserJsonSchema },
      preHandler: [authenticate, createValidator({ body: createUserSchema })],
    },
    async (req, reply) => createUser(req as never, reply)
  );

  server.get('/users/list', { preHandler: [authenticate] }, listUsers);

  server.get('/users/get/:id', { preHandler: [authenticate] }, async (req, reply) =>
    getUser(req as never, reply)
  );

  server.put(
    '/users/edit/:id',
    {
      schema: { body: updateUserJsonSchema },
      preHandler: [authenticate, createValidator({ body: updateUserSchema })],
    },
    async (req, reply) => updateUser(req as never, reply)
  );
}
