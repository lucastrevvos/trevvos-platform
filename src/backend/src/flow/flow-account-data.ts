import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import type { AccountData } from "../account-deletion/account-data.js";
import { FLOW_ACCOUNT_LOCK_SQL } from "./flow-session-state.js";

@Injectable()
export class FlowAccountData implements AccountData {
  async hasData(tx: PoolClient, userId: string) {
    const result = await tx.query(
      "SELECT 1 FROM trevvos_todo.account_links WHERE user_id=$1",
      [userId],
    );
    return result.rowCount === 1;
  }

  /** Erases lists and links. The caller decides whether a Flow-only marker is needed. */
  async eraseContent(tx: PoolClient, userId: string) {
    await tx.query(FLOW_ACCOUNT_LOCK_SQL, [userId]);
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
  }

  /** The account itself is going away, so its Flow-only deletion marker is not kept. */
  async erase(tx: PoolClient, userId: string) {
    await this.eraseContent(tx, userId);
    await tx.query("DELETE FROM trevvos_todo.account_deletions WHERE user_id=$1", [
      userId,
    ]);
  }
}
