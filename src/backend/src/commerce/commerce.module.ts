import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsController } from './organizations/organizations.controller.js';
import { OrganizationsService } from './organizations/organizations.service.js';

import { CatalogController } from './catalog/catalog.controller.js';
import { CatalogService } from './catalog/catalog.service.js';

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [OrganizationsController, CatalogController],
  providers: [OrganizationsService, CatalogService],
})
export class CommerceModule {}
