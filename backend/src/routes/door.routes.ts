import { FastifyInstance } from 'fastify';
import {
  listDoors,
  getDoor,
  getDoorLogs,
  getDoorActivity,
  getAllLogs,
  getDoorSyncByDeviceId,
  createDoor,
  updateDoor,
  deleteDoor,
  unpairDoor,
  addCard,
  updateCard,
  removeCard,
} from '../controllers/door.controller';
import { createValidator } from '../middlewares/validation';
import {
  createDoorSchema,
  createDoorJsonSchema,
  updateDoorSchema,
  updateDoorJsonSchema,
  createCardSchema,
  createCardJsonSchema,
  updateCardSchema,
  updateCardJsonSchema,
} from '../schemas/door.schema';

export default async function (server: FastifyInstance) {
  server.get('/doors', listDoors);
  server.get('/doors/by-device/:deviceId', getDoorSyncByDeviceId);
  server.get('/doors/:id/logs', getDoorLogs);
  server.get('/doors/:id/activity', getDoorActivity);
  server.get('/doors/:id', getDoor);
  server.get('/logs', getAllLogs);
  server.post(
    '/doors',
    {
      schema: { body: createDoorJsonSchema },
      preHandler: [createValidator({ body: createDoorSchema })],
    },
    async (req, reply) => createDoor(req as never, reply)
  );
  server.put('/doors/:id/unpair', async (req, reply) => unpairDoor(req as never, reply));
  server.put(
    '/doors/:id',
    {
      schema: { body: updateDoorJsonSchema },
      preHandler: [createValidator({ body: updateDoorSchema })],
    },
    async (req, reply) => updateDoor(req as never, reply)
  );
  server.delete('/doors/:id', async (req, reply) => deleteDoor(req as never, reply));

  server.post(
    '/doors/:id/cards',
    {
      schema: { body: createCardJsonSchema },
      preHandler: [createValidator({ body: createCardSchema })],
    },
    async (req, reply) => addCard(req as never, reply)
  );
  server.put(
    '/doors/:id/cards/:cardId',
    {
      schema: { body: updateCardJsonSchema },
      preHandler: [createValidator({ body: updateCardSchema })],
    },
    async (req, reply) => updateCard(req as never, reply)
  );
  server.delete('/doors/:id/cards/:cardId', async (req, reply) => removeCard(req as never, reply));
}
