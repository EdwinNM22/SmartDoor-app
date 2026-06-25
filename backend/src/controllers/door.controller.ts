import { FastifyRequest, FastifyReply } from 'fastify';
import { getDoorService } from '../services/door.service';
import { CreateDoorDTO, UpdateDoorDTO } from '../schemas/door.schema';
import { CreateCardDTO, UpdateCardDTO } from '../schemas/door.schema';
import { publishCommand, publishCardsUpdated } from '../mqtt/mqttClient';

const doorService = getDoorService();

export async function listDoors(_request: FastifyRequest, reply: FastifyReply) {
  try {
    const doors = await doorService.findAll();
    return reply.send({ message: 'Puertas obtenidas', data: doors });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener puertas', data: null });
  }
}

export async function getDoor(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.findById(request.params.id);
    if (!door) {
      return reply.status(404).send({ message: 'Puerta no encontrada', data: null });
    }
    return reply.send({ message: 'Puerta obtenida', data: door });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener puerta', data: null });
  }
}

export async function getDoorLogs(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.findById(request.params.id);
    if (!door) {
      return reply.status(404).send({ message: 'Puerta no encontrada', data: [] });
    }
    const logs = await doorService.getLogsByDoorId(request.params.id);
    return reply.send({ message: 'OK', data: logs });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener registros', data: [] });
  }
}

export async function getDoorActivity(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.findById(request.params.id);
    if (!door) {
      return reply.status(404).send({ message: 'Puerta no encontrada', data: [] });
    }
    const activity = await doorService.getActivityByDoorId(request.params.id);
    return reply.send({ message: 'OK', data: activity });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener actividad', data: [] });
  }
}

export async function getAllLogs(_request: FastifyRequest, reply: FastifyReply) {
  try {
    const logs = await doorService.getAllLogs();
    return reply.send({ message: 'OK', data: logs });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener registros', data: [] });
  }
}

/** ESP32 sync: returns only card UIDs for the door with this deviceId (no auth). */
export async function getDoorSyncByDeviceId(
  request: FastifyRequest<{ Params: { deviceId: string } }>,
  reply: FastifyReply
) {
  try {
    const data = await doorService.getCardUidsByDeviceId(request.params.deviceId);
    return reply.send({ message: 'OK', data });
  } catch {
    return reply.status(500).send({ message: 'Error al sincronizar', data: null });
  }
}

export async function createDoor(
  request: FastifyRequest<{ Body: CreateDoorDTO }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.create(request.body);
    return reply.status(201).send({ message: 'Puerta registrada', data: door });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
      return reply.status(400).send({ message: 'Datos inválidos', data: null });
    }
    if (message === 'Esta puerta ya está registrada.') {
      return reply.status(409).send({ message: message, data: null });
    }
    (request as FastifyRequest & { log: { error: (e: unknown) => void } }).log?.error?.(err);
    return reply.status(500).send({ message: message || 'Error al registrar puerta', data: null });
  }
}

export async function updateDoor(
  request: FastifyRequest<{ Params: { id: string }; Body: UpdateDoorDTO }>,
  reply: FastifyReply
) {
  try {
    if (request.body.isLocked !== undefined) {
      const existing = await doorService.findById(request.params.id);
      if (!existing) {
        return reply.status(404).send({ message: 'Puerta no encontrada', data: null });
      }
      if (existing.deviceId && !doorService.getDeviceOnline(existing.deviceId)) {
        return reply.status(400).send({
          message: 'La puerta está desconectada',
          data: null,
        });
      }
    }

    const door = await doorService.update(request.params.id, request.body);
    if (
      request.body.isLocked !== undefined &&
      door.deviceId
    ) {
      if (door.isLocked) {
        publishCommand(door.deviceId, 'lock');
      } else {
        publishCommand(door.deviceId, 'unlock');
        await doorService.recordRemoteOpen(door.id);
      }
    }
    if (request.body.deviceId !== undefined && door.deviceId) {
      publishCardsUpdated(door.deviceId);
    }
    return reply.send({ message: 'Puerta actualizada', data: door });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Puerta no encontrada') {
      return reply.status(404).send({ message, data: null });
    }
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
      return reply.status(400).send({ message: 'Datos inválidos', data: null });
    }
    (request as FastifyRequest & { log: { error: (e: unknown) => void } }).log?.error?.(err);
    return reply.status(500).send({ message: 'Error al actualizar puerta', data: null });
  }
}

export async function deleteDoor(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    await doorService.delete(request.params.id);
    return reply.send({ message: 'Puerta eliminada', data: null });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Puerta no encontrada') {
      return reply.status(404).send({ message, data: null });
    }
    return reply.status(500).send({ message: 'Error al eliminar puerta', data: null });
  }
}

/** Unpair: hide door from app (kept in DB). Re-pairing same ESP restores it. */
export async function unpairDoor(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    await doorService.unpair(request.params.id);
    return reply.send({ message: 'Puerta desemparejada', data: null });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Puerta no encontrada') {
      return reply.status(404).send({ message, data: null });
    }
    return reply.status(500).send({ message: 'Error al desemparejar puerta', data: null });
  }
}

export async function addCard(
  request: FastifyRequest<{ Params: { id: string }; Body: CreateCardDTO }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.addCard(request.params.id, request.body);
    if (door.deviceId) publishCardsUpdated(door.deviceId);
    return reply.status(201).send({ message: 'Tarjeta añadida', data: door });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Puerta no encontrada') {
      return reply.status(404).send({ message, data: null });
    }
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
      return reply.status(400).send({ message: 'Datos inválidos', data: null });
    }
    return reply.status(500).send({ message: 'Error al añadir tarjeta', data: null });
  }
}

export async function updateCard(
  request: FastifyRequest<{
    Params: { id: string; cardId: string };
    Body: UpdateCardDTO;
  }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.updateCard(
      request.params.id,
      request.params.cardId,
      request.body
    );
    if (door.deviceId) publishCardsUpdated(door.deviceId);
    return reply.send({ message: 'Tarjeta actualizada', data: door });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Puerta no encontrada' || message === 'Tarjeta no encontrada') {
      return reply.status(404).send({ message, data: null });
    }
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
      return reply.status(400).send({ message: 'Datos inválidos', data: null });
    }
    return reply.status(500).send({ message: 'Error al actualizar tarjeta', data: null });
  }
}

export async function removeCard(
  request: FastifyRequest<{ Params: { id: string; cardId: string } }>,
  reply: FastifyReply
) {
  try {
    const door = await doorService.removeCard(request.params.id, request.params.cardId);
    if (door.deviceId) publishCardsUpdated(door.deviceId);
    return reply.send({ message: 'Tarjeta eliminada', data: door });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Puerta no encontrada' || message === 'Tarjeta no encontrada') {
      return reply.status(404).send({ message, data: null });
    }
    return reply.status(500).send({ message: 'Error al eliminar tarjeta', data: null });
  }
}
