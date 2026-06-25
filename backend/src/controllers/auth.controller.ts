import { FastifyRequest, FastifyReply } from 'fastify';
import { AuthService } from '../services/auth.service';
import { RegisterDTO, LoginDTO } from '../schemas/auth.schema';
import { AuthenticatedRequest } from '../middlewares/auth';
import type { ApiResponse } from '../dtos/apiResponse.dto';
import { User } from '../entities/User';

const authService = new AuthService();

export async function register(
  request: FastifyRequest<{ Body: RegisterDTO }>,
  reply: FastifyReply
) {
  try {
    const user = await authService.register(request.body);
    const response: ApiResponse<typeof user> = {
      message: 'Usuario registrado exitosamente',
      data: user,
    };
    return reply.status(201).send(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'El email ya está registrado') {
      return reply.status(409).send({ message, data: null });
    }
    (request as FastifyRequest & { log: { error: (e: unknown) => void } }).log?.error?.(err);
    return reply.status(500).send({ message: 'Error al registrar usuario', data: null });
  }
}

export async function login(
  request: FastifyRequest<{ Body: LoginDTO }>,
  reply: FastifyReply
) {
  try {
    const user = await authService.login(request.body);
    const token = (request.server as { jwt: { sign: (p: object, o?: { expiresIn?: string }) => string } }).jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );
    reply.setCookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
      path: '/',
    });
    const { password: _, ...userWithoutPassword } = user;
    const response: ApiResponse<{ user: Omit<User, 'password'>; token: string }> = {
      message: 'Login exitoso',
      data: { user: userWithoutPassword, token },
    };
    return reply.send(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Credenciales inválidas') {
      return reply.status(401).send({ message, data: null });
    }
    (request as FastifyRequest & { log: { error: (e: unknown) => void } }).log?.error?.(err);
    return reply.status(500).send({ message: 'Error al iniciar sesión', data: null });
  }
}

export async function logout(_request: FastifyRequest, reply: FastifyReply) {
  reply.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
  return reply.send({ message: 'Sesión cerrada exitosamente', data: null });
}

export async function getProfile(request: AuthenticatedRequest, reply: FastifyReply) {
  try {
    const payload = request.user;
    if (!payload) {
      return reply.status(401).send({ message: 'No autorizado', data: null });
    }
    const user = await authService.findById(payload.id);
    if (!user) {
      return reply.status(404).send({ message: 'Usuario no encontrado', data: null });
    }
    const { password: _, ...rest } = user;
    return reply.send({ message: 'Perfil obtenido exitosamente', data: rest });
  } catch {
    return reply.status(500).send({ message: 'Error al obtener perfil', data: null });
  }
}
