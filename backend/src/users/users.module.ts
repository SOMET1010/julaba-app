import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { DuplicatesService } from './duplicates.service';
import { AdminUsersService } from './admin-users.service';
import { PinCryptoService } from '../auth/pin-crypto.service';
import { BackofficeUsersService } from './backoffice-users.service';
import { UsersController } from './users.controller';
import { User } from './entities/user.entity';
import { MarchandSousProfilHistorique } from './entities/marchand-sous-profil-historique.entity';
import { Identification } from '../identifications/identification.entity';
import { FeedbakSmsModule } from '../feedbak-sms/feedbak-sms.module';
import { AuditModule } from '../audit-log/audit-log.module';
import { NotificationsModule } from '../notifications/notifications.module';
// ActivationModule (et non AuthModule) : AuthModule dépend de WalletsModule qui
// dépend lui-même de UsersModule → importer AuthModule ici créerait un cycle.
// ActivationModule est autonome (P0.0, cf. activation.module.ts).
import { ActivationModule } from '../auth/activation.module';
import { Institution } from '../institutions/institution.entity';
import { InstitutionScopeGuard } from '../institutions/guards/institution-scope.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Identification, MarchandSousProfilHistorique, Institution]),
    FeedbakSmsModule,
    AuditModule,
    NotificationsModule,
    ActivationModule,
  ],
  controllers: [UsersController],
  providers: [
    UsersService,
    DuplicatesService,
    AdminUsersService,
    BackofficeUsersService,
    // SEC-08 : la création back-office pose désormais le PIN de l'identificateur.
    // `PinCryptoService` n'a aucune dépendance d'injection (clé lue dans
    // l'environnement à l'init) — on le fournit ici plutôt que d'importer
    // AuthModule, qui créerait un cycle avec UsersModule.
    PinCryptoService,
    InstitutionScopeGuard,
  ],
  exports: [
    UsersService,
    DuplicatesService,
    AdminUsersService,
    BackofficeUsersService,
  ],
})
export class UsersModule {}
