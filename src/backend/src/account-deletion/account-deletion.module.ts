import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { CommerceModule } from '../commerce/commerce.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DriversModule } from '../drivers/drivers.module.js';
import { FlowModule } from '../flow/flow.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OffersModule } from '../offers/offers.module.js';
import { AccountDeletionController } from './account-deletion.controller.js';
import { AccountDeletionService } from './account-deletion.service.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    IdentityModule,
    FlowModule,
    DriversModule,
    OffersModule,
    CommerceModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
  ],
  controllers: [AccountDeletionController],
  providers: [AccountDeletionService],
})
export class AccountDeletionModule {}
