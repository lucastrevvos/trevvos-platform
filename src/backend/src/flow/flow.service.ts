import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  checkFlowSession,
  FLOW_ACCOUNT_LOCK_SQL,
  FLOW_SESSION_SQL,
  type FlowSessionRow,
} from "./flow-session-state.js";
import { flowInviteWebLink } from "./flow-invite-page.js";
import { DatabaseService } from "../database/database.service.js";
import type {
  CreateInviteDto,
  CreateItemDto,
  UpdateItemDto,
} from "./flow.dto.js";
type Role = "OWNER" | "EDITOR" | "VIEWER";
type Invite = {
  token: string;
  listId: string;
  role: "EDITOR" | "VIEWER";
  expiresAt: Date;
  maxUses: number;
  uses: number;
  revoked: boolean;
};
const listFields = `id,title,created_at AT TIME ZONE 'UTC' AS "createdAt",updated_at AT TIME ZONE 'UTC' AS "updatedAt"`;
const itemFields = `id,list_id AS "listId",text,is_done AS "isDone",position,version,created_at AT TIME ZONE 'UTC' AS "createdAt",updated_at AT TIME ZONE 'UTC' AS "updatedAt"`;
const inviteFields = `token,list_id AS "listId",role,expires_at AT TIME ZONE 'UTC' AS "expiresAt",max_uses AS "maxUses",uses,revoked`;
const utc = "(now() AT TIME ZONE 'UTC')";
@Injectable()
export class FlowService {
  constructor(private readonly db: DatabaseService) {}
  private clean(value: string) {
    const v = value.trim();
    if (!v) throw new BadRequestException("Text is required");
    return v;
  }
  private async ensureGuest(tx: PoolClient, id: string) {
    await tx.query(
      "INSERT INTO trevvos_todo.guests(id) VALUES ($1) ON CONFLICT DO NOTHING",
      [id],
    );
  }
  private async role(
    tx: PoolClient,
    listId: string,
    guestId: string,
    edit = false,
  ) {
    const locked = await tx.query(
      "SELECT id FROM trevvos_todo.lists WHERE id=$1 FOR UPDATE",
      [listId],
    );
    if (!locked.rowCount) throw new NotFoundException("List not found");
    const role = (
      await tx.query<{ role: Role }>(
        "SELECT role FROM trevvos_todo.list_members WHERE list_id=$1 AND guest_id=$2",
        [listId, guestId],
      )
    ).rows[0]?.role;
    if (!role || (edit && role === "VIEWER"))
      throw new ForbiddenException("Insufficient role");
    return role;
  }
  private async touch(tx: PoolClient, id: string) {
    await tx.query(
      `UPDATE trevvos_todo.lists SET updated_at=${utc} WHERE id=$1`,
      [id],
    );
  }
  private async lockAccount(tx: PoolClient, userId: string) {
    await tx.query(FLOW_ACCOUNT_LOCK_SQL, [userId]);
  }
  private async activeSession(
    tx: PoolClient,
    userId: string,
    sessionId: string,
  ) {
    return checkFlowSession(
      (await tx.query<FlowSessionRow>(FLOW_SESSION_SQL, [sessionId, userId]))
        .rows[0],
    );
  }
  async accountStatus(userId: string, sessionId: string) {
    const row = checkFlowSession(
      (
        await this.db.query<FlowSessionRow>(FLOW_SESSION_SQL, [
          sessionId,
          userId,
        ])
      ).rows[0],
    );
    return { deletedAt: row.deleted_at?.toISOString() ?? null };
  }
  async deleteAccount(userId: string, sessionId: string) {
    return this.db.transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      await this.activeSession(tx, userId, sessionId);
      const link = (
        await tx.query<{ guest_id: string }>(
          "SELECT guest_id FROM trevvos_todo.account_links WHERE user_id=$1",
          [userId],
        )
      ).rows[0];
      if (link) {
        const guest = link.guest_id;
        // Serialize against list changes. A stale request cannot recreate a removed guest.
        await tx.query(
          `SELECT l.id FROM trevvos_todo.lists l WHERE
          l.owner_guest_id=$1 OR EXISTS (SELECT 1 FROM trevvos_todo.list_members m WHERE m.list_id=l.id AND m.guest_id=$1)
          OR EXISTS (SELECT 1 FROM trevvos_todo.invites i WHERE i.list_id=l.id AND i.created_by_guest_id=$1)
          OR EXISTS (SELECT 1 FROM trevvos_todo.todo_items t WHERE t.list_id=l.id AND t.updated_by_guest_id=$1)
          ORDER BY l.id FOR UPDATE`,
          [guest],
        );
        await tx.query(
          "DELETE FROM trevvos_todo.lists WHERE owner_guest_id=$1",
          [guest],
        );
        await tx.query(
          "DELETE FROM trevvos_todo.invites WHERE created_by_guest_id=$1",
          [guest],
        );
        await tx.query(
          "DELETE FROM trevvos_todo.account_links WHERE user_id=$1",
          [userId],
        );
        // FK cascades memberships and nulls last-editor attribution on third-party items.
        await tx.query("DELETE FROM trevvos_todo.guests WHERE id=$1", [guest]);
      }
      // Keep anonymous rows so deleting the account does not reset the global AI budget.
      await tx.query(
        "UPDATE trevvos_todo.ai_usage SET user_id=NULL WHERE user_id=$1",
        [userId],
      );
      const cutoff = (
        await tx.query<{ deleted_at: Date }>(
          `INSERT INTO trevvos_todo.account_deletions(user_id,deleted_at)
         VALUES($1,clock_timestamp()) ON CONFLICT(user_id) DO UPDATE
         SET deleted_at=EXCLUDED.deleted_at RETURNING deleted_at`,
          [userId],
        )
      ).rows[0];
      return { deletedAt: cutoff.deleted_at.toISOString() };
    });
  }
  async accountGuest(userId: string, sessionId: string) {
    return this.db.transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      await this.activeSession(tx, userId, sessionId);
      const existing = (
        await tx.query<{ guest_id: string }>(
          "SELECT guest_id FROM trevvos_todo.account_links WHERE user_id=$1",
          [userId],
        )
      ).rows[0];
      if (existing) return existing.guest_id;
      const id = randomUUID();
      await this.ensureGuest(tx, id);
      const created = await tx.query(
        "INSERT INTO trevvos_todo.account_links(user_id,guest_id) VALUES ($1,$2) ON CONFLICT(user_id) DO NOTHING RETURNING guest_id",
        [userId, id],
      );
      if (created.rowCount) return id;
      await tx.query("DELETE FROM trevvos_todo.guests WHERE id=$1", [id]);
      const winner = (
        await tx.query<{ guest_id: string }>(
          "SELECT guest_id FROM trevvos_todo.account_links WHERE user_id=$1",
          [userId],
        )
      ).rows[0];
      if (!winner) throw new ConflictException("Account initialization failed");
      return winner.guest_id;
    });
  }
  async bootstrap(id: string) {
    return this.db.transaction(async (tx) => {
      const result = await tx.query(
        `UPDATE trevvos_todo.guests SET last_seen_at=${utc} WHERE id=$1`,
        [id],
      );
      if (!result.rowCount)
        throw new NotFoundException("Flow account not found");
      return { guestId: id, created: false };
    });
  }
  async lists(id: string) {
    return (
      await this.db.query(
        `SELECT l.id,l.title,l.created_at AT TIME ZONE 'UTC' AS "createdAt",l.updated_at AT TIME ZONE 'UTC' AS "updatedAt",m.role FROM trevvos_todo.list_members m JOIN trevvos_todo.lists l ON l.id=m.list_id WHERE m.guest_id=$1 ORDER BY m.joined_at DESC,l.id`,
        [id],
      )
    ).rows;
  }
  async createList(guestId: string, title: string) {
    return this.db.transaction(async (tx) => {
      const id = randomUUID();
      const row = (
        await tx.query(
          `INSERT INTO trevvos_todo.lists(id,title,owner_guest_id) VALUES ($1,$2,$3) RETURNING ${listFields}`,
          [id, this.clean(title), guestId],
        )
      ).rows[0];
      await tx.query(
        "INSERT INTO trevvos_todo.list_members(list_id,guest_id,role) VALUES($1,$2,'OWNER')",
        [id, guestId],
      );
      return { ...row, role: "OWNER" };
    });
  }
  async leave(guest: string, list: string) {
    return this.db.transaction(async (tx) => {
      if ((await this.role(tx, list, guest)) === "OWNER")
        throw new ForbiddenException("Owner cannot leave");
      await tx.query(
        "DELETE FROM trevvos_todo.list_members WHERE list_id=$1 AND guest_id=$2",
        [list, guest],
      );
      return { success: true };
    });
  }
  async deleteList(guest: string, list: string) {
    return this.db.transaction(async (tx) => {
      if ((await this.role(tx, list, guest)) !== "OWNER")
        throw new ForbiddenException("Only owner can delete");
      await tx.query("DELETE FROM trevvos_todo.lists WHERE id=$1", [list]);
      return { success: true };
    });
  }
  async items(guest: string, list: string) {
    return this.db.transaction(async (tx) => {
      await this.role(tx, list, guest);
      return (
        await tx.query(
          `SELECT ${itemFields} FROM trevvos_todo.todo_items WHERE list_id=$1 ORDER BY position,created_at,id`,
          [list],
        )
      ).rows;
    });
  }
  async addItem(guest: string, list: string, dto: CreateItemDto) {
    return this.db.transaction(async (tx) => {
      await this.role(tx, list, guest, true);
      const row = (
        await tx.query(
          `INSERT INTO trevvos_todo.todo_items(id,list_id,text,position,updated_by_guest_id) VALUES($1,$2,$3,COALESCE($4,(SELECT COALESCE(MAX(position),-1)+1 FROM trevvos_todo.todo_items WHERE list_id=$2)),$5) RETURNING ${itemFields}`,
          [
            randomUUID(),
            list,
            this.clean(dto.text),
            dto.position ?? null,
            guest,
          ],
        )
      ).rows[0];
      await this.touch(tx, list);
      return row;
    });
  }
  async updateItem(
    guest: string,
    list: string,
    item: string,
    dto: UpdateItemDto,
  ) {
    if (
      dto.text === undefined &&
      dto.isDone === undefined &&
      dto.position === undefined
    )
      throw new BadRequestException("No changes provided");
    return this.db.transaction(async (tx) => {
      await this.role(tx, list, guest, true);
      const result = await tx.query(
        `UPDATE trevvos_todo.todo_items SET text=COALESCE($3,text),is_done=COALESCE($4,is_done),position=COALESCE($5,position),updated_by_guest_id=$6,updated_at=${utc},version=version+1 WHERE list_id=$1 AND id=$2 AND ($7::integer IS NULL OR version=$7) RETURNING ${itemFields}`,
        [
          list,
          item,
          dto.text === undefined ? null : this.clean(dto.text),
          dto.isDone ?? null,
          dto.position ?? null,
          guest,
          dto.version ?? null,
        ],
      );
      if (!result.rowCount) {
        if (
          dto.version !== undefined &&
          (
            await tx.query(
              "SELECT id FROM trevvos_todo.todo_items WHERE list_id=$1 AND id=$2",
              [list, item],
            )
          ).rowCount
        )
          throw new ConflictException("Item version changed");
        throw new NotFoundException("Item not found");
      }
      await this.touch(tx, list);
      return result.rows[0];
    });
  }
  async deleteItem(guest: string, list: string, item: string) {
    return this.db.transaction(async (tx) => {
      await this.role(tx, list, guest, true);
      if (
        !(
          await tx.query(
            "DELETE FROM trevvos_todo.todo_items WHERE list_id=$1 AND id=$2",
            [list, item],
          )
        ).rowCount
      )
        throw new NotFoundException("Item not found");
      await this.touch(tx, list);
      return { ok: true };
    });
  }
  async createInvite(guest: string, list: string, dto: CreateInviteDto) {
    return this.db.transaction(async (tx) => {
      await this.role(tx, list, guest, true);
      const token = randomBytes(24).toString("base64url");
      const row = (
        await tx.query<Invite>(
          `INSERT INTO trevvos_todo.invites(id,list_id,token,role,expires_at,max_uses,created_by_guest_id) VALUES($1,$2,$3,$4,$5::timestamptz AT TIME ZONE 'UTC',$6,$7) RETURNING ${inviteFields}`,
          [
            randomUUID(),
            list,
            token,
            dto.role ?? "EDITOR",
            new Date(
              Date.now() + (dto.expiresInDays ?? 30) * 86400000,
            ).toISOString(),
            dto.maxUses ?? 50,
            guest,
          ],
        )
      ).rows[0];
      const webLink = flowInviteWebLink(token, process.env.FLOW_PUBLIC_ORIGIN);
      return {
        ...row,
        webLink,
        inviteUrl: webLink,
        deepLink: "todolistrevvos://todo/invite/" + token,
      };
    });
  }
  async previewInvite(token: string) {
    const invite = (
      await this.db.query<Invite & { title: string }>(
        `SELECT i.token,i.list_id AS "listId",i.role,i.expires_at AT TIME ZONE 'UTC' AS "expiresAt",i.max_uses AS "maxUses",i.uses,i.revoked,l.title FROM trevvos_todo.invites i JOIN trevvos_todo.lists l ON l.id=i.list_id WHERE i.token=$1`,
        [token],
      )
    ).rows[0];
    if (!invite) throw new NotFoundException("Invite not found");
    const { title, listId, ...data } = invite;
    return {
      ...data,
      isExpired: invite.expiresAt.getTime() <= Date.now(),
      remainingUses: Math.max(0, invite.maxUses - invite.uses),
      list: { id: listId, title },
    };
  }
  async join(guest: string, token: string) {
    return this.db.transaction(async (tx) => {
      const listId = (
        await tx.query<{ list_id: string }>(
          "SELECT list_id FROM trevvos_todo.invites WHERE token=$1",
          [token],
        )
      ).rows[0]?.list_id;
      if (!listId) throw new NotFoundException("Invite not found");
      const list = (
        await tx.query<{ id: string; title: string }>(
          "SELECT id,title FROM trevvos_todo.lists WHERE id=$1 FOR UPDATE",
          [listId],
        )
      ).rows[0];
      const i = (
        await tx.query<Invite>(
          `SELECT ${inviteFields} FROM trevvos_todo.invites WHERE token=$1 FOR UPDATE`,
          [token],
        )
      ).rows[0];
      if (!list || !i) throw new NotFoundException("Invite not found");
      if (i.revoked || i.expiresAt.getTime() <= Date.now())
        throw new ForbiddenException("Invite unavailable");
      const member = (
        await tx.query<{ role: Role }>(
          "SELECT role FROM trevvos_todo.list_members WHERE list_id=$1 AND guest_id=$2",
          [listId, guest],
        )
      ).rows[0];
      if (member)
        return {
          listId,
          list,
          role: member.role,
          joined: true,
          alreadyMember: true,
        };
      if (i.uses >= i.maxUses)
        throw new ForbiddenException("Invite max uses reached");
      await tx.query(
        "INSERT INTO trevvos_todo.list_members(list_id,guest_id,role) VALUES($1,$2,$3)",
        [listId, guest, i.role],
      );
      await tx.query(
        "UPDATE trevvos_todo.invites SET uses=uses+1 WHERE token=$1",
        [token],
      );
      await this.touch(tx, listId);
      return { listId, list, role: i.role, joined: true, alreadyMember: false };
    });
  }
  async revoke(guest: string, list: string, token: string) {
    return this.db.transaction(async (tx) => {
      const role = await this.role(tx, list, guest, true);
      if (
        !(
          await tx.query(
            "UPDATE trevvos_todo.invites SET revoked=true WHERE token=$1 AND list_id=$2 AND ($3 OR created_by_guest_id=$4)",
            [token, list, role === "OWNER", guest],
          )
        ).rowCount
      )
        throw new ForbiddenException("Invite unavailable");
      return { ok: true, revoked: true };
    });
  }
}
