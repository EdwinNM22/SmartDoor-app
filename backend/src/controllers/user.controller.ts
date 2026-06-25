import { FastifyRequest, FastifyReply } from 'fastify';
import { UserService } from '../services/user.service';
import { AuthenticatedRequest } from '../middlewares/auth';
import type { ApiResponse } from '../dtos/apiResponse.dto';
import { CreateUserDTO, UpdateUserDTO } from '../schemas/user.schema';

const userService = new UserService();

export async function createUser(
  request: FastifyRequest<{ Body: CreateUserDTO }>,
  reply: FastifyReply
) {
  try {
    if (!(request as AuthenticatedRequest).user) {
      return reply.status(401).send({ message: 'No autorizado', data: null });
    }
    const newUser = await userService.create(request.body);
    return reply.status(201).send({ message: 'Usuario creado exitosamente', data: newUser });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'El email ya está registrado') {
      return reply.status(409).send({ message, data: null });
    }
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
      return reply.status(400).send({ message: 'Datos inválidos', data: null });
    }
    (request as FastifyRequest & { log: { error: (e: unknown) => void } }).log?.error?.(err);
    return reply.status(500).send({ message: 'Error al crear usuario', data: null });
  }
}

export async function listUsers(request: FastifyRequest, reply: FastifyReply) {
  try {
    if (!(request as AuthenticatedRequest).user) {
      return reply.status(401).send({ message: 'No autorizado', data: null });
    }
    const users = await userService.findAll();
    return reply.send({ message: 'Usuarios obtenidos exitosamente', data: users });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener usuarios', data: null });
  }
}

export async function getUser(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    if (!(request as AuthenticatedRequest).user) {
      return reply.status(401).send({ message: 'No autorizado', data: null });
    }
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ message: 'ID inválido', data: null });
    }
    const user = await userService.findById(id);
    if (!user) {
      return reply.status(404).send({ message: 'Usuario no encontrado', data: null });
    }
    return reply.send({ message: 'Usuario obtenido exitosamente', data: user });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener usuario', data: null });
  }
}

export async function updateUser(
  request: FastifyRequest<{ Params: { id: string }; Body: UpdateUserDTO }>,
  reply: FastifyReply
) {
  try {
    if (!(request as AuthenticatedRequest).user) {
      return reply.status(401).send({ message: 'No autorizado', data: null });
    }
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ message: 'ID inválido', data: null });
    }
    const updated = await userService.update(id, request.body);
    return reply.send({ message: 'Usuario actualizado exitosamente', data: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Usuario no encontrado') {
      return reply.status(404).send({ message, data: null });
    }
    if (message === 'El email ya está registrado') {
      return reply.status(409).send({ message, data: null });
    }
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ZodError') {
      return reply.status(400).send({ message: 'Datos inválidos', data: null });
    }
    (request as FastifyRequest & { log: { error: (e: unknown) => void } }).log?.error?.(err);
    return reply.status(500).send({ message: 'Error al actualizar usuario', data: null });
  }
}
