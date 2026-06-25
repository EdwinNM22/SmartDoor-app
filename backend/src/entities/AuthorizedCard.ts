import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Door } from './Door';

@Entity('authorized_cards')
export class AuthorizedCard {
  @PrimaryColumn('varchar', { length: 36 })
  id: string;

  @Column({ name: 'door_id', type: 'varchar', length: 36 })
  doorId: string;

  @ManyToOne(() => Door, (door) => door.authorizedCards, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'door_id' })
  door: Door;

  @Column({ name: 'registered_name', type: 'varchar', length: 255 })
  registeredName: string;

  /** NFC card UID (hex, e.g. "14:88:c3:01"). Set when user taps card on reader during add. */
  @Column({ name: 'card_uid', type: 'varchar', length: 32, nullable: true })
  cardUid: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
