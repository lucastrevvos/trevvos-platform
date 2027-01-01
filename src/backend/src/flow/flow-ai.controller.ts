import {
  Body,
  Controller,
  Header,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import { type AuthenticatedRequest } from "../identity/auth/authentication.guard.js";
import { FlowSessionGuard } from "./flow-session.guard.js";
import { FlowAiService } from "./flow-ai.service.js";
import { SuggestItemsDto } from "./flow.dto.js";
@Controller("ai/suggestions")
@UseGuards(FlowSessionGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class FlowAiController {
  constructor(private readonly ai: FlowAiService) {}
  @Post("list-items")
  @Header("Cache-Control", "no-store")
  @UseGuards(ThrottlerGuard)
  suggest(@Req() req: AuthenticatedRequest, @Body() dto: SuggestItemsDto) {
    if (!req.auth) throw new UnauthorizedException();
    return this.ai.suggest(dto, req.auth.userId, req.auth.sessionId);
  }
}
