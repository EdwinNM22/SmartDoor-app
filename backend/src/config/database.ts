import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { User } from '../entities/User';
import { Door } from '../entities/Door';
import { AuthorizedCard } from '../entities/AuthorizedCard';
import { DoorOpenLog } from '../entities/DoorOpenLog';
import { CardActionLog } from '../entities/CardActionLog';

config();

export const AppDataSource = new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306'),
  username: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'maglock',
  synchronize: process.env.DB_SYNCHRONIZE === 'true' || process.env.NODE_ENV !== 'production',
  logging: process.env.DB_LOGGING === 'true',
  entities: [User, Door, AuthorizedCard, DoorOpenLog, CardActionLog],
});
