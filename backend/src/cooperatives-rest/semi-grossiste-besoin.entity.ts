import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Miroir TypeORM du DDL BesoinsB2B : les contrôleurs lisent encore en SQL brut. */
@Entity('semi_grossiste_besoins')
export class SemiGrossisteBesoin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'demi_grossiste_id', type: 'uuid' })
  demiGrossisteId: string;

  @Column({ type: 'varchar', length: 255 })
  produit: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  categorie: string | null;

  @Column({ type: 'numeric' })
  quantite: number;

  @Column({ type: 'varchar', length: 50 })
  unite: string;

  @Column({ type: 'varchar', length: 30, default: 'normale' })
  priorite: string;

  @Column({ type: 'varchar', length: 50, default: 'en_attente' })
  statut: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
