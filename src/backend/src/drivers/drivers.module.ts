import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { IdentityModule } from '../identity/identity.module.js';

import { DriverAccountData } from './driver-account-data.js';
import { DriversService } from './drivers.service.js';
import { DriversController } from './drivers.controller.js';

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [DriversController],
  providers: [DriversService, DriverAccountData],
  exports: [DriverAccountData],
})
export class DriversModule {}
