import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { User } from '../entities/User';
import { CreateUserDTO, UpdateUserDTO } from '../schemas/user.schema';
import * as bcrypt from 'bcryptjs';

export class UserService {
  private userRepository: Repository<User>;

  constructor() {
    this.userRepository = AppDataSource.getRepository(User);
  }

  async findAll(): Promise<Omit<User, 'password'>[]> {
    const users = await this.userRepository.find({ order: { createdAt: 'DESC' } });
    return users.map(({ password: _, ...u }) => u);
  }

  async findById(id: number): Promise<Omit<User, 'password'> | null> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) return null;
    const { password: _, ...rest } = user;
    return rest;
  }

  async create(data: CreateUserDTO): Promise<Omit<User, 'password'>> {
    const existing = await this.userRepository.findOne({ where: { email: data.email } });
    if (existing) throw new Error('El email ya está registrado');

    const hashedPassword = await bcrypt.hash(data.password, 10);
    const user = this.userRepository.create({
      ...data,
      password: hashedPassword,
      role: data.role || 'usuario',
      phone: data.phone ?? null,
      description: data.description ?? null,
      license: data.license ?? null,
    });
    const saved = await this.userRepository.save(user);
    const { password: _, ...rest } = saved;
    return rest;
  }

  async update(id: number, data: UpdateUserDTO): Promise<Omit<User, 'password'>> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) throw new Error('Usuario no encontrado');

    if (data.email !== user.email) {
      const existing = await this.userRepository.findOne({ where: { email: data.email } });
      if (existing) throw new Error('El email ya está registrado');
    }

    const updateData: Partial<User> = {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
    };
    if (data.password && data.password.trim() !== '') {
      updateData.password = await bcrypt.hash(data.password, 10);
    }
    if (data.role !== undefined) updateData.role = data.role;
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.license !== undefined) updateData.license = data.license;

    await this.userRepository.update(id, updateData);
    const updated = await this.userRepository.findOne({ where: { id } });
    if (!updated) throw new Error('Error al actualizar usuario');
    const { password: _, ...rest } = updated;
    return rest;
  }
}
