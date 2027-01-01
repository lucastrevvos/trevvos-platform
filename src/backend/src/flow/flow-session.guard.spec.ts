import { describe, it, expect, vi } from "vitest";
import { type ExecutionContext } from "@nestjs/common";
import { type DatabaseService } from "../database/database.service.js";
import { type AuthenticationGuard } from "../identity/auth/authentication.guard.js";
import { FlowSessionGuard } from "./flow-session.guard.js";

describe("Flow session guard", () => {
  const setup = (rowCount: number) => {
    const auth = { canActivate: vi.fn(async () => true) };
    const db = { query: vi.fn(async () => ({ rowCount })) };
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ auth: { userId: "u", sessionId: "s" } }),
      }),
    } as unknown as ExecutionContext;
    const guard = new FlowSessionGuard(
      auth as unknown as AuthenticationGuard,
      db as unknown as DatabaseService,
    );
    return { guard, context, db, auth };
  };
  it("checks the verified user and session against active sessions", async () => {
    const { guard, context, db } = setup(1);
    expect(await guard.canActivate(context)).toBe(true);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("revoked_at IS NULL"),
      ["s", "u"],
    );
  });
  it("rejects revoked, expired or nonexistent sessions", async () => {
    const { guard, context } = setup(0);
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
    });
  });
  it("does not query sessions for invalid bearer", async () => {
    const { guard, context, auth, db } = setup(1);
    auth.canActivate.mockRejectedValueOnce(new Error("invalid bearer"));
    await expect(guard.canActivate(context)).rejects.toThrow("invalid bearer");
    expect(db.query).not.toHaveBeenCalled();
  });
});
