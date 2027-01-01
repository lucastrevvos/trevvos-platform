import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../database/database.service.js";
import {
  checkFlowSession,
  FLOW_ACCOUNT_LOCK_SQL,
  FLOW_SESSION_SQL,
  type FlowSessionRow,
} from "./flow-session-state.js";

export type AiTokens = { input: number | null; output: number | null };

// A missing or malformed limit must never mean "unlimited". Zero blocks all calls.
export function aiLimit(value: string | undefined, fallback: number) {
  const text = value?.trim() ?? "";
  return /^\d{1,6}$/.test(text) ? Number(text) : fallback;
}

@Injectable()
export class FlowAiUsageService {
  constructor(private readonly db: DatabaseService) {}

  /** Counts every attempt before calling the provider, so failures cannot bypass the budget. */
  async reserve(userId: string, sessionId: string, model: string) {
    const userLimit = aiLimit(process.env.AI_SUGGESTIONS_DAILY_USER_LIMIT, 20);
    const globalLimit = aiLimit(
      process.env.AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT,
      500,
    );
    return this.db.transaction(async (tx) => {
      // Same lock as account deletion: a late request cannot re-attach usage to a deleted account.
      await tx.query(FLOW_ACCOUNT_LOCK_SQL, [userId]);
      checkFlowSession(
        (await tx.query<FlowSessionRow>(FLOW_SESSION_SQL, [sessionId, userId]))
          .rows[0],
      );
      await tx.query("SELECT pg_advisory_xact_lock(741004)");
      await tx.query(
        "DELETE FROM trevvos_todo.ai_usage WHERE created_at < now() - interval '90 days'",
      );
      const used = (
        await tx.query<{ user_count: number; global_count: number }>(
          `SELECT count(*) FILTER (WHERE user_id=$1)::int AS user_count,
             count(*)::int AS global_count
           FROM trevvos_todo.ai_usage
           WHERE created_at > clock_timestamp() - interval '24 hours'`,
          [userId],
        )
      ).rows[0];
      if (used.user_count >= userLimit)
        throw new HttpException(
          {
            code: "AI_USER_LIMIT",
            message: "Daily AI suggestion limit reached",
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      if (used.global_count >= globalLimit)
        throw new HttpException(
          {
            code: "AI_GLOBAL_LIMIT",
            message: "AI suggestions are temporarily unavailable",
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      const id = randomUUID();
      await tx.query(
        `INSERT INTO trevvos_todo.ai_usage(id,user_id,operation,provider,model)
         VALUES ($1,$2,'flow.suggest-items','openai',$3)`,
        [id, userId, model],
      );
      return id;
    });
  }

  async complete(id: string, succeeded: boolean, tokens: AiTokens) {
    await this.db.query(
      `UPDATE trevvos_todo.ai_usage SET status=$2,input_tokens=$3,output_tokens=$4,
       completed_at=clock_timestamp() WHERE id=$1`,
      [id, succeeded ? "SUCCEEDED" : "FAILED", tokens.input, tokens.output],
    );
  }
}
