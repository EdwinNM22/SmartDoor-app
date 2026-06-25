import {
  Entity,
  PrimaryColumn,
  Column,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AuthorizedCard } from './AuthorizedCard';

@Entity('doors')
export class Door {
  @PrimaryColumn('varchar', { length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 255, default: 'Por configurar' })
  location: string;

  @Column({ name: 'is_locked', type: 'boolean', default: true })
  isLocked: boolean;

  @Column({ name: 'last_opened_at', type: 'datetime', nullable: true })
  lastOpenedAt: Date | null;

  @Column({ name: 'device_id', type: 'varchar', length: 255, nullable: true })
  deviceId: string | null;

  /** When true, door is hidden from the app (unpaired). Re-pairing the same ESP restores it. */
  @Column({ type: 'boolean', default: false })
  archived: boolean;

  @OneToMany(() => AuthorizedCard, (card) => card.door, { cascade: true })
  authorizedCards: AuthorizedCard[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
