import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Door } from './Door';

export type CardActionType = 'added' | 'renamed' | 'removed';

@Entity('card_action_logs')
export class CardActionLog {
  @PrimaryColumn('varchar', { length: 36 })
  id: string;

  @Column({ name: 'door_id', type: 'varchar', length: 36 })
  doorId: string;

  @ManyToOne(() => Door, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'door_id' })
  door: Door;

  @Column({ name: 'action', type: 'varchar', length: 20 })
  action: CardActionType;

  @Column({ name: 'card_id', type: 'varchar', length: 36, nullable: true })
  cardId: string | null;

  @Column({ name: 'card_registered_name', type: 'varchar', length: 255 })
  cardRegisteredName: string;

  @Column({ name: 'previous_registered_name', type: 'varchar', length: 255, nullable: true })
  previousRegisteredName: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
