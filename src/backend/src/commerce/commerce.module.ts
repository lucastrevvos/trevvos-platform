import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsController } from './organizations/organizations.controller.js';
import { CommerceAccountData } from './organizations/commerce-account-data.js';
import { OrganizationsService } from './organizations/organizations.service.js';

import { CatalogController } from './catalog/catalog.controller.js';
import { CatalogService } from './catalog/catalog.service.js';

import { InventoryController } from './inventory/inventory.controller.js';
import { InventoryService } from './inventory/inventory.service.js';

import { MercadoLivreController } from './channels/mercado-livre.controller.js';
import { MercadoLivreService } from './channels/mercado-livre.service.js';

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [OrganizationsController, CatalogController, InventoryController, MercadoLivreController],
  providers: [
    OrganizationsService, CatalogService, InventoryService, CommerceAccountData, MercadoLivreService,
  ],
  exports: [CommerceAccountData],
})
export class CommerceModule {}
