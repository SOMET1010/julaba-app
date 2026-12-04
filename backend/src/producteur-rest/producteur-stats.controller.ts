import { Controller, Get, UseGuards } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

/**
 * Statistiques producteur AUTORITATIVES (calculées en base), pour le tableau de
 * bord. Remplace le calcul client de ProducteurContext.getStats() qui était
 * faux : « Récoltes du jour » affichait `recoltes.length` (un COMPTE) en kg, et
 * `revenusTotal` ne sommait que les récoltes 'vendue' (jamais atteint) → 0,
 * alors que la page Commandes affichait le vrai chiffre.
 *
 * Sources de vérité :
 *  • Production (kg)  → table `recoltes`, SUM(quantite).
 *  • Revenus (FCFA)   → table `commandes` du vendeur, SUM(total) hors
 *    annulée/litige ET payée (statut_paiement='paye') : un revenu est de
 *    l'argent ENCAISSÉ, pas une promesse (PROD-05/BUG-010, audit 20/10).
 *
 * Lecture seule, aucun contact portefeuille (règle « argent gelé »).
 */
@UseGuards(JwtAuthGuard)
@Controller('producteur')
export class ProducteurStatsController {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  @Get('stats')
  async stats(@CurrentUser() user: User) {
    // Production (kg) — récoltes de ce producteur (total + du jour).
    const [rec] = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(quantite), 0)                                                   AS kg_total,
         COALESCE(SUM(CASE WHEN date_recolte = CURRENT_DATE THEN quantite ELSE 0 END), 0) AS kg_jour,
         COUNT(*)                                                                     AS recoltes_count,
         COALESCE(SUM(stock_disponible), 0)                                           AS stock_disponible,
         COALESCE(SUM(stock_vendu), 0)                                                AS stock_vendu,
         COALESCE(SUM(stock_livre), 0)                                                AS stock_livre
       FROM recoltes
       WHERE user_id = $1`,
      [user.id],
    );

    // Revenus (FCFA) — commandes où ce producteur est vendeur, hors
    // annulée/litige. PROD-05 : « Revenus » ne compte QUE l'encaissé
    // (statut_paiement='paye') ; le reste est exposé à part
    // (revenusEnAttente) pour ne rien cacher, sans le présenter comme de
    // l'argent en caisse.
    const [rev] = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(total) FILTER (WHERE statut_paiement = 'paye'), 0)                                               AS revenus_total,
         COALESCE(SUM(CASE WHEN created_at::date = CURRENT_DATE AND statut_paiement = 'paye' THEN total ELSE 0 END), 0) AS revenus_jour,
         COALESCE(SUM(total) FILTER (WHERE statut_paiement <> 'paye'), 0)                                              AS revenus_en_attente,
         COUNT(*) FILTER (WHERE statut IN ('en_attente', 'confirmee', 'en_livraison')) AS commandes_en_cours
       FROM commandes
       WHERE vendeur_id = $1
         AND statut NOT IN ('annulee', 'litige')`,
      [user.id],
    );

    // Volumes commandés et livrés : les commandes annulées/litigieuses ne
    // représentent plus un engagement de vente. La livraison reste exposée
    // séparément car « vendu » signifie réservation confirmée, pas remise.
    const [volumes] = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(quantite) FILTER (WHERE statut NOT IN ('annulee', 'litige')), 0) AS commandes_kg,
         COALESCE(SUM(quantite) FILTER (WHERE statut = 'livree'), 0) AS livrees_kg
       FROM commandes
       WHERE vendeur_id = $1`,
      [user.id],
    );

    // Publications actives sur le marché.
    const [pub] = await this.dataSource.query(
      `SELECT COUNT(*) AS n
       FROM publications
       WHERE user_id = $1 AND active = true AND statut = 'disponible'`,
      [user.id],
    );

    const n = (v: unknown) => Number(v) || 0;
    return {
      // Production (kg) — jamais un compte.
      recoltesKgTotal: n(rec?.kg_total),
      recoltesKgJour: n(rec?.kg_jour),
      recoltesCount: n(rec?.recoltes_count),
      stockDisponibleKg: n(rec?.stock_disponible),
      stockVenduKg: n(rec?.stock_vendu),
      stockLivreKg: n(rec?.stock_livre),
      commandesKg: n(volumes?.commandes_kg),
      livreesKg: n(volumes?.livrees_kg),
      // Revenus (FCFA) — source de vérité = commandes du vendeur ENCAISSÉES.
      revenusTotal: n(rev?.revenus_total),
      revenusJour: n(rev?.revenus_jour),
      revenusEnAttente: n(rev?.revenus_en_attente),
      commandesEnCours: n(rev?.commandes_en_cours),
      // Marché.
      publicationsActives: n(pub?.n),
    };
  }
}
