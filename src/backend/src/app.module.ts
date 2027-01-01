import { FlowModule } from './flow/flow.module.js';
import { AccountDeletionModule } from './account-deletion/account-deletion.module.js';
import { AdminModule } from './admin/admin.module.js';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';
import { parsePort } from './config/port.config.js';
import { DatabaseModule } from './database/database.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { DriversModule } from './drivers/drivers.module.js';
import { OffersModule } from './offers/offers.module.js';
import { RecordsModule } from './records/records.module.js';
import { CommerceModule } from './commerce/commerce.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      validate: (config) => ({
        ...config,
        PORT: parsePort(config.PORT),
      }),
    }),
    DatabaseModule,
    IdentityModule,
    DriversModule,
    OffersModule,
    RecordsModule,
    CommerceModule,
    AdminModule,
    FlowModule,
    AccountDeletionModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
