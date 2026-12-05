import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './admin.controller';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminGroupesController } from './admin-groupes.controller';
import { AdminWalletsController } from './admin-wallets.controller';
import { AdminService } from './admin.service';
import { AdminWalletsService } from './admin-wallets.service';
import { User } from '../users/entities/user.entity';
import { Cooperative } from '../cooperatives-rest/cooperative.entity';
import { AuditLog } from '../audit-rest/audit-log.entity';
import { WalletsModule } from '../wallets/wallets.module';
import { FeedbakSmsModule } from '../feedbak-sms/feedbak-sms.module';
import { VoiceModule } from '../voice/voice.module';
import { Institution } from '../institutions/institution.entity';
import { InstitutionScopeGuard } from '../institutions/guards/institution-scope.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Cooperative, AuditLog, Institution]),
    WalletsModule,
    FeedbakSmsModule,
    VoiceModule,
  ],
  controllers: [AdminController, AdminAnalyticsController, AdminGroupesController, AdminWalletsController],
  providers: [AdminService, AdminWalletsService, InstitutionScopeGuard],
})
export class AdminModule {}
