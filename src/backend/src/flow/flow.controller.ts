import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { type AuthenticatedRequest } from "../identity/auth/authentication.guard.js";
import { AccessTokenService } from "../identity/auth/access-token.service.js";
import { FlowService } from "./flow.service.js";
import {
  CreateInviteDto,
  CreateItemDto,
  CreateListDto,
  UpdateItemDto,
} from "./flow.dto.js";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
@Controller("v1/todo")
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class FlowController {
  constructor(
    private readonly flow: FlowService,
    private readonly tokens: AccessTokenService,
  ) {}
  private async guest(req: AuthenticatedRequest, header?: string) {
    if (req.headers.authorization !== undefined) {
      const token = req.headers.authorization.match(/^Bearer ([^\s]+)$/i)?.[1];
      if (!token) throw new UnauthorizedException();
      let userId: string;
      try {
        userId = (await this.tokens.verify(token)).sub;
      } catch {
        throw new UnauthorizedException();
      }
      return this.flow.accountGuest(userId);
    }
    if (!header || !uuid.test(header))
      throw new BadRequestException("Invalid or missing X-Guest-Id");
    return this.flow.legacyGuest(header.toLowerCase());
  }
  @Post("guest/bootstrap")
  @Header("Cache-Control", "no-store")
  async bootstrap(
    @Req() req: AuthenticatedRequest,
    @Headers("x-guest-id") g?: string,
  ) {
    const result = await this.flow.bootstrap(await this.guest(req, g));
    return req.headers.authorization ? { created: result.created } : result;
  }
  @Get("shared-lists")
  @Header("Cache-Control", "no-store")
  async lists(
    @Req() req: AuthenticatedRequest,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.lists(await this.guest(req, g));
  }
  @Post("shared-lists")
  @Header("Cache-Control", "no-store")
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateListDto,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.createList(await this.guest(req, g), dto.title);
  }
  @Post("shared-lists/:listId/leave")
  @Header("Cache-Control", "no-store")
  async leave(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.leave(await this.guest(req, g), id);
  }
  @Delete("shared-lists/:listId")
  @Header("Cache-Control", "no-store")
  async remove(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.deleteList(await this.guest(req, g), id);
  }
  @Get("shared-lists/:listId/items")
  @Header("Cache-Control", "no-store")
  async items(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.items(await this.guest(req, g), id);
  }
  @Post("shared-lists/:listId/items")
  @Header("Cache-Control", "no-store")
  async addItem(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Body() dto: CreateItemDto,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.addItem(await this.guest(req, g), id, dto);
  }
  @Patch("shared-lists/:listId/items/:itemId")
  @Header("Cache-Control", "no-store")
  async update(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Param("itemId", ParseUUIDPipe) item: string,
    @Body() dto: UpdateItemDto,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.updateItem(await this.guest(req, g), id, item, dto);
  }
  @Delete("shared-lists/:listId/items/:itemId")
  @Header("Cache-Control", "no-store")
  async deleteItem(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Param("itemId", ParseUUIDPipe) item: string,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.deleteItem(await this.guest(req, g), id, item);
  }
  @Post("shared-lists/:listId/invites")
  @Header("Cache-Control", "no-store")
  async invite(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Body() dto: CreateInviteDto,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.createInvite(await this.guest(req, g), id, dto);
  }
  @Post("shared-lists/:listId/invites/:token/revoke")
  @Header("Cache-Control", "no-store")
  async revoke(
    @Req() req: AuthenticatedRequest,
    @Param("listId", ParseUUIDPipe) id: string,
    @Param("token") token: string,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.revoke(await this.guest(req, g), id, token);
  }
  @Get("invites/:token")
  @Header("Cache-Control", "no-store")
  preview(@Param("token") token: string) {
    return this.flow.previewInvite(token);
  }
  @Post("invites/:token/join")
  @Header("Cache-Control", "no-store")
  async join(
    @Req() req: AuthenticatedRequest,
    @Param("token") token: string,
    @Headers("x-guest-id") g?: string,
  ) {
    return this.flow.join(await this.guest(req, g), token);
  }
}
