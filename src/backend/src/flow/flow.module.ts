import { Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { DatabaseModule } from "../database/database.module.js";
import { IdentityModule } from "../identity/identity.module.js";
import { FlowDeletionPageController } from "./flow-deletion-page.controller.js";
import { FlowController } from "./flow.controller.js";
import { FlowSessionGuard } from "./flow-session.guard.js";
import { FlowService } from "./flow.service.js";
import { FlowAiController } from "./flow-ai.controller.js";
import { FlowAiService } from "./flow-ai.service.js";
@Module({
  imports: [
    DatabaseModule,
    IdentityModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 3 }]),
  ],
  controllers: [FlowController, FlowAiController, FlowDeletionPageController],
  providers: [FlowService, FlowAiService, FlowSessionGuard],
})
export class FlowModule {}
