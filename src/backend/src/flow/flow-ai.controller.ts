import {
  Body,
  Controller,
  Header,
  Post,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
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
  suggest(@Body() dto: SuggestItemsDto) {
    return this.ai.suggest(dto);
  }
}
