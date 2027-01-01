import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { type AuthenticatedRequest } from "../identity/auth/authentication.guard.js";
import { FlowSessionGuard } from "./flow-session.guard.js";
import { FlowService } from "./flow.service.js";
import {
  CreateInviteDto,
  CreateItemDto,
  CreateListDto,
  DeleteFlowAccountDto,
  UpdateItemDto,
} from "./flow.dto.js";

@Controller("v1/todo")
@UseGuards(FlowSessionGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class FlowController {
  constructor(private readonly flow: FlowService) {}
  private async guest(req: AuthenticatedRequest) {
    if (!req.auth) throw new UnauthorizedException();
    return this.flow.accountGuest(req.auth.userId, req.auth.sessionId);
  }
  @Get("account/status")
  @Header("Cache-Control", "no-store")
  status(@Req() req: AuthenticatedRequest) {
    if (!req.auth) throw new UnauthorizedException();
    return this.flow.accountStatus(req.auth.userId, req.auth.sessionId);
  }
  @Post("account/delete")
  @Header("Cache-Control", "no-store")
  deleteAccount(
    @Req() req: AuthenticatedRequest,
    @Body() _dto: DeleteFlowAccountDto,
  ) {
    if (!req.auth) throw new UnauthorizedException();
    return this.flow.deleteAccount(req.auth.userId, req.auth.sessionId);
  }
  @Post("guest/bootstrap")
  @Header("Cache-Control", "no-store")
  async bootstrap(@Req() req: AuthenticatedRequest) {
    const result = await this.flow.bootstrap(await this.guest(req));
    return { created: result.created };
  }
  @Get("shared-lists")
  @Header("Cache-Control", "no-store")
  async lists(@Req() req: AuthenticatedRequest) {
    return this.flow.lists(await this.guest(req));
  }
  @Post("shared-lists")
  @Header("Cache-Control", "no-store")
  async create(@Req() req: AuthenticatedRequest, @Body() dto: CreateListDto) {
    return this.flow.createList(await this.guest(req), dto.title);
  }
  @Post("shared-lists/:listId/leave")
  @Header("Cache-Control", "no-store")
  async leave(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
  ) {
    return this.flow.leave(await this.guest(req), id);
  }
  @Delete("shared-lists/:listId")
  @Header("Cache-Control", "no-store")
  async remove(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
  ) {
    return this.flow.deleteList(await this.guest(req), id);
  }
  @Get("shared-lists/:listId/items")
  @Header("Cache-Control", "no-store")
  async items(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
  ) {
    return this.flow.items(await this.guest(req), id);
  }
  @Post("shared-lists/:listId/items")
  @Header("Cache-Control", "no-store")
  async addItem(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Body() dto: CreateItemDto,
  ) {
    return this.flow.addItem(await this.guest(req), id, dto);
  }
  @Patch("shared-lists/:listId/items/:itemId")
  @Header("Cache-Control", "no-store")
  async update(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Param("itemId", ParseUUIDPipe) item: string,
    @Body() dto: UpdateItemDto,
  ) {
    return this.flow.updateItem(await this.guest(req), id, item, dto);
  }
  @Delete("shared-lists/:listId/items/:itemId")
  @Header("Cache-Control", "no-store")
  async deleteItem(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Param("itemId", ParseUUIDPipe) item: string,
  ) {
    return this.flow.deleteItem(await this.guest(req), id, item);
  }
  @Post("shared-lists/:listId/invites")
  @Header("Cache-Control", "no-store")
  async invite(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Body() dto: CreateInviteDto,
  ) {
    return this.flow.createInvite(await this.guest(req), id, dto);
  }
  @Post("shared-lists/:listId/invites/:token/revoke")
  @Header("Cache-Control", "no-store")
  async revoke(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Param("token") token: string,
  ) {
    return this.flow.revoke(await this.guest(req), id, token);
  }
  @Get("invites/:token")
  @Header("Cache-Control", "no-store")
  preview(@Param("token") token: string) {
    return this.flow.previewInvite(token);
  }
  @Post("invites/:token/join")
  @Header("Cache-Control", "no-store")
  async join(@Req() req: AuthenticatedRequest, @Param("token") token: string) {
    return this.flow.join(await this.guest(req), token);
  }
}
