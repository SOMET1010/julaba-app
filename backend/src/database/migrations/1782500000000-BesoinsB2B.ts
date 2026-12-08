import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Approvisionnement B2B — besoins propres du grossiste et demandes du
 * demi-grossiste.
 *
 * Les contrôleurs avaient historiquement créé ces tables à la première requête
 * avec `CREATE TABLE IF NOT EXISTS`. Cette migration rend le schéma explicite
 * pour les bases existantes et conserve la compatibilité avec ces contrôleurs
 * idempotents pendant la période de bascule.
 *
 * Les colonnes *_id restent des UUID sans FK : les imports historiques peuvent
 * contenir des utilisateurs supprimés et le domaine applique déjà le contrôle
 * de rôle côté service. Les index portent les deux lectures métier : besoins
 * propres d'un acteur et file consolidable par statut.
 */
export class BesoinsB2B1782500000000 implements MigrationInterface {
  name = 'BesoinsB2B1782500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.grossiste_besoins (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        grossiste_id uuid NOT NULL,
        produit varchar(255) NOT NULL,
        categorie varchar(120),
        quantite numeric NOT NULL CHECK (quantite > 0),
        unite varchar(50) NOT NULL,
        priorite varchar(30) NOT NULL DEFAULT 'normale',
        statut varchar(50) NOT NULL DEFAULT 'en_attente',
        notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.semi_grossiste_besoins (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        demi_grossiste_id uuid NOT NULL,
        produit varchar(255) NOT NULL,
        categorie varchar(120),
        quantite numeric NOT NULL CHECK (quantite > 0),
        unite varchar(50) NOT NULL,
        priorite varchar(30) NOT NULL DEFAULT 'normale',
        statut varchar(50) NOT NULL DEFAULT 'en_attente',
        notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_grossiste_besoins_owner_status
        ON public.grossiste_besoins (grossiste_id, statut, created_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_semi_grossiste_besoins_owner_status
        ON public.semi_grossiste_besoins (demi_grossiste_id, statut, created_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_semi_grossiste_besoins_consolidation
        ON public.semi_grossiste_besoins (statut, created_at DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS public.idx_semi_grossiste_besoins_consolidation`);
    await queryRunner.query(`DROP INDEX IF EXISTS public.idx_semi_grossiste_besoins_owner_status`);
    await queryRunner.query(`DROP INDEX IF EXISTS public.idx_grossiste_besoins_owner_status`);
    await queryRunner.query(`DROP TABLE IF EXISTS public.semi_grossiste_besoins`);
    await queryRunner.query(`DROP TABLE IF EXISTS public.grossiste_besoins`);
  }
}
