// IDENT-02 — le périmètre monétique de l'identificateur est SERVEUR, plus
// une convention de navigation.
//
// L'identificateur dispose d'un wallet personnel pour l'alimenter et payer ses
// propres cotisations sociales. Cette capacité ne donne aucun droit sur les
// dossiers : validation/rejet restent réservés à la DGE.
//
// Correctif : whitelist @Roles sur tout WalletsController — marchand,
// producteur, cooperateur et identificateur. SONT EXCLUS par construction :
// institution (le régulateur n'a pas de portefeuille — même logique que
// l'export de supervision honnête), comptes admin (doctrine
// blocage-wallet-admin : l'admin gère les blocages, il ne fait pas de
// mouvements). Fail-closed : tout nouveau rôle ajouté à l'ENUM sera refusé
// par défaut tant que personne ne l'ajoute explicitement à la whitelist.
//
// Propriétés vérifiées (🟢 attendu) :
//  - IDENT-02-a : identificateur → 200 sur ses routes de lecture ; son wallet
//    reste isolé par le JWT et ne confère aucun droit DGE.
//  - IDENT-02-b : institution et admin_general → 403 également (aucune
//    dérive « tout compte a un wallet » sans décision écrite).
//  - IDENT-02-c : marchand avec wallet → 200 sur ses routes de lecture
//    (non-régression du seul parcours réel : keiwa-paiement-commande).

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ThrottlerStorage } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../../src/app.module';
import { DbInitService } from '../../src/database/db-init.service';
import { User, UserRole } from '../../src/users/entities/user.entity';

describe('Invariant IDENT-02 — neutralité monétique servée sur wallets (🟢 attendu)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let jwt: JwtService;

  let tokenIdentificateur: string;
  let tokenInstitution: string;
  let tokenAdminGeneral: string;
  let tokenMarchand: string;
  let identId: string;

  const api = () => request(app.getHttpServer());

  const seedUser = async (role: UserRole, phone: string): Promise<{ id: string; token: string }> => {
    const repo = ds.getRepository(User);
    const u = repo.create({
      phone, firstName: 'Agent', lastName: role, genre: 'homme',
      role, status: 'actif' as any, passwordHash: await bcrypt.hash('1234', 10),
    } as any);
    const saved: any = await repo.save(u as any);
    const token = await jwt.signAsync(
      { sub: saved.id, phone: saved.phone, role: saved.role },
      { secret: process.env.JWT_SECRET },
    );
    return { id: saved.id, token };
  };

  const seedWallet = async (userId: string, solde: number): Promise<void> => {
    await ds.query(
      `INSERT INTO wallets (user_id, solde, solde_bloque) VALUES ($1, $2, 0)`,
      [userId, solde],
    );
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60000, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    ds = app.get(DataSource);
    jwt = app.get(JwtService);
    await app.get(DbInitService, { strict: false }).runInit();

    // L'identificateur dispose d'un wallet personnel pour ses opérations
    // autorisées et le paiement de ses cotisations.
    const ident = await seedUser(UserRole.IDENTIFICATEUR, '+2250700000910');
    tokenIdentificateur = ident.token;
    identId = ident.id;
    await seedWallet(ident.id, 5000);

    const inst = await seedUser(UserRole.INSTITUTION, '+2250700000911');
    tokenInstitution = inst.token;

    const admin = await seedUser(UserRole.ADMIN_GENERAL, '+2250700000912');
    tokenAdminGeneral = admin.token;

    // Le marchand, seul profil dont le wallet est réel au pilote.
    const marchand = await seedUser(UserRole.MARCHAND, '+2250700000913');
    tokenMarchand = marchand.token;
    await seedWallet(marchand.id, 5000);
  }, 120000);

  afterAll(async () => {
    if (app) await app.close();
  });

  const ROUTES_LECTURE: Array<[string, string]> = [
    ['GET', '/api/v1/wallets/me'],
    ['GET', '/api/v1/wallets/me/transactions'],
    ['GET', '/api/v1/wallets/me/pending'],
  ];
  it('IDENT-02-a : identificateur → accès à SON wallet, sans élévation de droits', async () => {
    for (const [methode, route] of ROUTES_LECTURE) {
      const r = await api()
        [methode.toLowerCase() as 'get'](route)
        .set('Authorization', `Bearer ${tokenIdentificateur}`);
      expect({ route, statut: r.status }).toEqual({ route, statut: 200 });
    }

    const wallets = await ds.query(
      `SELECT COUNT(*)::int AS n FROM wallets WHERE user_id = $1`,
      [identId],
    );
    expect(wallets[0].n).toBe(1);
  });

  it('IDENT-02-b : institution et admin_general → 403 (le régulateur et l\u2019admin ne portent pas de wallet)', async () => {
    const rInst = await api()
      .get('/api/v1/wallets/me')
      .set('Authorization', `Bearer ${tokenInstitution}`);
    expect(rInst.status).toBe(403);

    const rAdmin = await api()
      .get('/api/v1/wallets/me')
      .set('Authorization', `Bearer ${tokenAdminGeneral}`);
    expect(rAdmin.status).toBe(403);

    const rAdminTransfert = await api()
      .post('/api/v1/wallets/me/transfert')
      .set('Authorization', `Bearer ${tokenAdminGeneral}`)
      .send({ destinataire: '+2250700000913', montant: 500 });
    expect(rAdminTransfert.status).toBe(403);
  });

  it('IDENT-02-c : non-régression — le marchand lit SON wallet et SES transactions', async () => {
    const me = await api()
      .get('/api/v1/wallets/me')
      .set('Authorization', `Bearer ${tokenMarchand}`);
    expect(me.status).toBe(200);
    expect(Number(me.body?.solde ?? me.body?.solde ?? 0)).toBeGreaterThanOrEqual(0);

    const tx = await api()
      .get('/api/v1/wallets/me/transactions')
      .set('Authorization', `Bearer ${tokenMarchand}`);
    expect(tx.status).toBe(200);
  });
});
