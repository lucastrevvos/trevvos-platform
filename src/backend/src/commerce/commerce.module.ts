import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsController } from './organizations/organizations.controller.js';
import { OrganizationsService } from './organizations/organizations.service.js';

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
})
export class CommerceModule {}
