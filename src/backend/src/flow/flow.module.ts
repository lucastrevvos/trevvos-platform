import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerModule } from "@nestjs/throttler";
import { DatabaseModule } from "../database/database.module.js";
import { IdentityModule } from "../identity/identity.module.js";
import { FlowDeletionPageController } from "./flow-deletion-page.controller.js";
import { FlowInvitePageController } from "./flow-invite-page.controller.js";
import { FlowController } from "./flow.controller.js";
import { FlowSessionGuard } from "./flow-session.guard.js";
import { FlowService } from "./flow.service.js";
import { FlowAiController } from "./flow-ai.controller.js";
import { FlowAccountData } from "./flow-account-data.js";
import { FlowAiService } from "./flow-ai.service.js";
import { FlowAiUsageService } from "./flow-ai-usage.service.js";
import { FlowPrivacyPageController } from "./flow-privacy-page.controller.js";
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    IdentityModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 3 }]),
  ],
  controllers: [FlowController, FlowAiController, FlowDeletionPageController, FlowInvitePageController, FlowPrivacyPageController],
  providers: [FlowService, FlowAccountData, FlowAiService, FlowAiUsageService, FlowSessionGuard],
  exports: [FlowAccountData],
})
export class FlowModule {}
