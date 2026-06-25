import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Door } from './Door';

@Entity('door_open_logs')
export class DoorOpenLog {
  @PrimaryColumn('varchar', { length: 36 })
  id: string;

  @Column({ name: 'door_id', type: 'varchar', length: 36 })
  doorId: string;

  @ManyToOne(() => Door, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'door_id' })
  door: Door;

  @Column({ name: 'opened_at', type: 'datetime' })
  openedAt: Date;

  /** Who opened: card's registered name or "La aplicación" */
  @Column({ name: 'opened_by', type: 'varchar', length: 255 })
  openedBy: string;
}
