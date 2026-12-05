import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentificationsController } from './identifications.controller';
import { Identification } from './identification.entity';
import { FeedbakSmsModule } from '../feedbak-sms/feedbak-sms.module';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit-log/audit-log.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { User } from '../users/entities/user.entity';
import { Institution } from '../institutions/institution.entity';
import { InstitutionScopeGuard } from '../institutions/guards/institution-scope.guard';

@Module({
  imports: [TypeOrmModule.forFeature([Identification, User, Institution]), FeedbakSmsModule, AuthModule, AuditModule, NotificationsModule],
  controllers: [IdentificationsController],
  providers: [InstitutionScopeGuard],
})
export class IdentificationsModule {}
