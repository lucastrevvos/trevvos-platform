import { randomUUID } from "node:crypto";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module.js";
import { DatabaseService } from "../src/database/database.service.js";
import { FlowAiUsageService } from "../src/flow/flow-ai-usage.service.js";
import { AccessTokenService } from "../src/identity/auth/access-token.service.js";
describe("Flow HTTP contract (isolated test database)", () => {
  let app: INestApplication;
  const owner = randomUUID(),
    editor = randomUUID(),
    viewer = randomUUID(),
    stranger = randomUUID(),
    user = randomUUID(),
    aiUser = randomUUID(),
    aiOther = randomUUID();
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
    const db = app.get(DatabaseService);
    for (const id of [owner, editor, viewer, stranger, user, aiUser, aiOther]) {
      await db.query("INSERT INTO identity.users(id) VALUES ($1)", [id]);
    }
  });
  afterAll(async () => {
    if (!app) return;
    try {
      const db = app.get(DatabaseService);
      await db.transaction(async (tx) => {
        const linked = await tx.query<{ guest_id: string }>(
          "DELETE FROM trevvos_todo.account_links WHERE user_id=ANY($1::uuid[]) RETURNING guest_id",
          [[owner, editor, viewer, stranger, user, aiUser, aiOther]],
        );
        const guests = [
          owner,
          editor,
          viewer,
          stranger,
          ...linked.rows.map((x) => x.guest_id),
        ];
        await tx.query(
          "DELETE FROM trevvos_todo.lists WHERE owner_guest_id=ANY($1::uuid[])",
          [guests],
        );
        await tx.query(
          "DELETE FROM trevvos_todo.guests WHERE id=ANY($1::uuid[])",
          [guests],
        );
        await tx.query(
          "DELETE FROM identity.refresh_tokens WHERE session_id IN (SELECT id FROM identity.sessions WHERE user_id=ANY($1::uuid[]))",
          [[owner, editor, viewer, stranger, user, aiUser, aiOther]],
        );
        await tx.query(
          "DELETE FROM identity.sessions WHERE user_id=ANY($1::uuid[])",
          [[owner, editor, viewer, stranger, user, aiUser, aiOther]],
        );
        await tx.query(
          "DELETE FROM trevvos_todo.account_deletions WHERE user_id=ANY($1::uuid[])",
          [[owner, editor, viewer, stranger, user, aiUser, aiOther]],
        );
        await tx.query("DELETE FROM identity.users WHERE id=ANY($1::uuid[])", [
          [owner, editor, viewer, stranger, user, aiUser, aiOther],
        ]);
      });
    } finally {
      await app.close();
    }
  });
  it("requires authenticated collaboration, absolute PATCH, version conflict and account isolation", async () => {
    const http = request(app.getHttpServer()),
      root = "/v1/todo/shared-lists";
    const tokens = app.get(AccessTokenService);
    const bearer = async (id: string) => {
      const sid = randomUUID();
      await app
        .get(DatabaseService)
        .query(
          "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
          [sid, id],
        );
      return "Bearer " + (await tokens.issue(id, sid));
    };
    const ownerAuth = await bearer(owner),
      editorAuth = await bearer(editor),
      viewerAuth = await bearer(viewer),
      strangerAuth = await bearer(stranger);
    await http.get(root).expect(401);
    await http.get(root).set("X-Guest-Id", owner).expect(401);
    await http
      .post("/v1/todo/guest/bootstrap")
      .set("X-Guest-Id", owner)
      .expect(401);
    await http.get("/v1/todo/invites/not-a-token").expect(401);
    await http
      .post("/ai/suggestions/list-items")
      .send({ title: "x" })
      .expect(401);
    const created = await http
      .post(root)
      .set("Authorization", ownerAuth)
      .send({ title: "Compras" })
      .expect(201);
    const list = root + "/" + created.body.id;
    const item = await http
      .post(list + "/items")
      .set("Authorization", ownerAuth)
      .send({ text: "Leite" })
      .expect(201);
    const invite = await http
      .post(list + "/invites")
      .set("Authorization", ownerAuth)
      .send({ role: "EDITOR", maxUses: 1 })
      .expect(201);
    expect(invite.body.webLink).toContain("/flow/invite/" + invite.body.token);
    expect(invite.body.inviteUrl).toBe(invite.body.webLink);
    await http
      .get("/flow/invite/" + invite.body.token)
      .expect(200)
      .expect("Cache-Control", "no-store")
      .expect("Referrer-Policy", "no-referrer")
      .expect("X-Robots-Tag", "noindex, nofollow")
      .expect("Content-Security-Policy", /default-src 'none'/)
      .expect((response) => {
        expect(response.text).toContain("todolistrevvos://todo/invite/" + invite.body.token);
        expect(response.text).not.toContain("Compras");
      });
    await http.get("/flow/invite/invalid").expect(404);
    const join = "/v1/todo/invites/" + invite.body.token + "/join";
    await http.post(join).set("Authorization", editorAuth).expect(201);
    await http.post(join).set("Authorization", editorAuth).expect(201);
    await http.post(join).set("Authorization", strangerAuth).expect(403);
    const updated = await http
      .patch(list + "/items/" + item.body.id)
      .set("Authorization", editorAuth)
      .send({ isDone: true, version: 1 })
      .expect(200);
    expect(updated.body).toMatchObject({ isDone: true, version: 2 });
    await http
      .patch(list + "/items/" + item.body.id)
      .set("Authorization", ownerAuth)
      .send({ isDone: false, version: 1 })
      .expect(409);
    const view = await http
      .post(list + "/invites")
      .set("Authorization", ownerAuth)
      .send({ role: "VIEWER" })
      .expect(201);
    await http
      .post("/v1/todo/invites/" + view.body.token + "/join")
      .set("Authorization", viewerAuth)
      .expect(201);
    await http
      .post(list + "/items")
      .set("Authorization", viewerAuth)
      .send({ text: "x" })
      .expect(403);
    await http
      .get(list + "/items")
      .set("Authorization", strangerAuth)
      .expect(403);
    const userAuth = await bearer(user);
    await http
      .get(root)
      .set("Authorization", userAuth)
      .set("X-Guest-Id", owner)
      .expect(200, []);
    await http
      .get(root)
      .set("Authorization", "Bearer invalid")
      .set("X-Guest-Id", owner)
      .expect(401);
    await http
      .get(root)
      .set(
        "Authorization",
        "Bearer " + (await tokens.issue(user, randomUUID())),
      )
      .expect(401);
    await http
      .post("/identity/auth/logout")
      .set("Authorization", editorAuth)
      .expect(204);
    await http.get(root).set("Authorization", editorAuth).expect(401);
    await http
      .get(list + "/items")
      .set("Authorization", ownerAuth)
      .expect(200);
  });
  it("deletes only the authenticated Flow account, preserves other products and prevents stale Flow sessions", async () => {
    const http = request(app.getHttpServer()),
      root = "/v1/todo";
    const db = app.get(DatabaseService),
      tokens = app.get(AccessTokenService);
    const bearer = async (id: string) => {
      const sid = randomUUID();
      await db.query(
        "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
        [sid, id],
      );
      return "Bearer " + (await tokens.issue(id, sid));
    };
    const a = await bearer(user),
      oldSecondDevice = await bearer(user),
      b = await bearer(stranger);
    await http
      .get("/flow/account-deletion")
      .expect(200)
      .expect("Content-Type", /html/)
      .expect("Cache-Control", "no-store")
      .expect("Content-Security-Policy", /img-src data:/)
      .expect(/Excluir conta do Trevvos Flow/);
    await http
      .post(root + "/account/delete")
      .send({ confirmation: "DELETE_FLOW_ACCOUNT" })
      .expect(401);
    await http
      .post(root + "/account/delete")
      .set("Authorization", a)
      .send({ confirmation: "wrong" })
      .expect(400);
    await http
      .post(root + "/account/delete")
      .set("Authorization", a)
      .send({ confirmation: "DELETE_FLOW_ACCOUNT", userId: stranger })
      .expect(400);
    const personal = await http
      .post(root + "/shared-lists")
      .set("Authorization", a)
      .send({ title: "Lista de A" })
      .expect(201);
    const other = await http
      .post(root + "/shared-lists")
      .set("Authorization", b)
      .send({ title: "Lista de B" })
      .expect(201);
    const p = root + "/shared-lists/" + personal.body.id,
      o = root + "/shared-lists/" + other.body.id;
    const toOther = await http
      .post(o + "/invites")
      .set("Authorization", b)
      .send({ role: "EDITOR" })
      .expect(201);
    await http
      .post(root + "/invites/" + toOther.body.token + "/join")
      .set("Authorization", a)
      .expect(201);
    const contribution = await http
      .post(o + "/items")
      .set("Authorization", a)
      .send({ text: "Conteúdo colaborativo" })
      .expect(201);
    const authoredInvite = await http
      .post(o + "/invites")
      .set("Authorization", a)
      .send({ role: "VIEWER" })
      .expect(201);
    const toPersonal = await http
      .post(p + "/invites")
      .set("Authorization", a)
      .send({ role: "VIEWER" })
      .expect(201);
    await http
      .post(root + "/invites/" + toPersonal.body.token + "/join")
      .set("Authorization", b)
      .expect(201);
    const link = (
      await db.query<{ guest_id: string }>(
        "SELECT guest_id FROM trevvos_todo.account_links WHERE user_id=$1",
        [user],
      )
    ).rows[0];
    const deletion = await http
      .post(root + "/account/delete")
      .set("Authorization", a)
      .send({ confirmation: "DELETE_FLOW_ACCOUNT" })
      .expect(201);
    expect(typeof deletion.body.deletedAt).toBe("string");
    await http
      .get(root + "/shared-lists")
      .set("Authorization", a)
      .expect(410);
    await http
      .get(root + "/account/status")
      .set("Authorization", oldSecondDevice)
      .expect(410);
    await http
      .post(root + "/shared-lists")
      .set("Authorization", oldSecondDevice)
      .send({ title: "stale write" })
      .expect(410);
    await http
      .post("/ai/suggestions/list-items")
      .set("Authorization", oldSecondDevice)
      .send({ title: "x" })
      .expect(410);
    await http.get("/identity/me").set("Authorization", a).expect(200);
    await http
      .get(p + "/items")
      .set("Authorization", b)
      .expect(404);
    await http
      .get(root + "/invites/" + authoredInvite.body.token)
      .set("Authorization", b)
      .expect(404);
    await http
      .get(o + "/items")
      .set("Authorization", b)
      .expect(200);
    const item = (
      await db.query<{ updated_by_guest_id: string | null }>(
        "SELECT updated_by_guest_id FROM trevvos_todo.todo_items WHERE id=$1",
        [contribution.body.id],
      )
    ).rows[0];
    expect(item.updated_by_guest_id).toBeNull();
    expect(
      (
        await db.query("SELECT 1 FROM trevvos_todo.guests WHERE id=$1", [
          link.guest_id,
        ])
      ).rowCount,
    ).toBe(0);
    const fresh = await bearer(user);
    await http
      .get(root + "/account/status")
      .set("Authorization", fresh)
      .expect(200, { deletedAt: deletion.body.deletedAt });
    await http
      .get(root + "/shared-lists")
      .set("Authorization", fresh)
      .expect(200, []);
    await http
      .get(o + "/items")
      .set("Authorization", fresh)
      .expect(403);
    await http
      .get(root + "/shared-lists")
      .set("Authorization", oldSecondDevice)
      .expect(410);
  });
  it("serves a public privacy policy linked to account deletion", async () => {
    await request(app.getHttpServer())
      .get("/flow/privacy")
      .expect(200)
      .expect("Content-Type", /html/)
      .expect("Content-Security-Policy", /default-src 'none'/)
      .expect(/Política de Privacidade do Trevvos Flow/)
      .expect(/href="\/flow\/account-deletion"/);
  });
  it("enforces persistent AI limits under concurrency and anonymizes usage on deletion", async () => {
    const http = request(app.getHttpServer());
    const db = app.get(DatabaseService),
      tokens = app.get(AccessTokenService),
      usage = app.get(FlowAiUsageService);
    await db.query("DELETE FROM trevvos_todo.ai_usage");
    const session = async (id: string) => {
      const sid = randomUUID();
      await db.query(
        "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
        [sid, id],
      );
      return sid;
    };
    const sid = await session(aiUser),
      otherSid = await session(aiOther);
    const auth = "Bearer " + (await tokens.issue(aiUser, sid));
    vi.stubEnv("AI_SUGGESTIONS_ENABLED", "true");
    vi.stubEnv("OPENAI_API_KEY", "fake-test-key");
    vi.stubEnv("AI_SUGGESTIONS_DAILY_USER_LIMIT", "3");
    vi.stubEnv("AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT", "4");
    const provider = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        usage: { prompt_tokens: 80, completion_tokens: 9 },
        choices: [{ message: { content: '{"suggestions":["Ovos"]}' } }],
      }),
    }));
    vi.stubGlobal("fetch", provider);
    const body = {
      title: "Compras",
      type: "shopping",
      locale: "pt-BR",
      existingItems: [],
    };
    const suggest = () =>
      http
        .post("/ai/suggestions/list-items")
        .set("Authorization", auth)
        .send(body);
    await suggest().expect(201, { suggestions: ["Ovos"] });
    const row = (
      await db.query("SELECT * FROM trevvos_todo.ai_usage WHERE user_id=$1", [
        aiUser,
      ])
    ).rows[0];
    expect(row).toMatchObject({
      status: "SUCCEEDED",
      input_tokens: 80,
      output_tokens: 9,
    });
    expect(JSON.stringify(row)).not.toMatch(/Compras|Ovos/);
    const burst = await Promise.allSettled(
      Array.from({ length: 6 }, () => usage.reserve(aiUser, sid, "test")),
    );
    expect(burst.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    const denied = await suggest().expect(429);
    expect(denied.body.code).toBe("AI_USER_LIMIT");
    expect(provider).toHaveBeenCalledTimes(1);
    await usage.reserve(aiOther, otherSid, "test");
    await expect(
      usage.reserve(aiOther, otherSid, "test"),
    ).rejects.toMatchObject({ status: 503 });
    await http
      .post("/v1/todo/account/delete")
      .set("Authorization", auth)
      .send({ confirmation: "DELETE_FLOW_ACCOUNT" })
      .expect(201);
    const after = (
      await db.query<{ linked: number; total: number }>(
        "SELECT count(*) FILTER (WHERE user_id=$1)::int AS linked, count(*)::int AS total FROM trevvos_todo.ai_usage",
        [aiUser],
      )
    ).rows[0];
    expect(after).toEqual({ linked: 0, total: 4 });
    await expect(usage.reserve(aiUser, sid, "test")).rejects.toMatchObject({
      status: 410,
    });
    await db.query(
      "UPDATE trevvos_todo.ai_usage SET created_at=now()-interval '91 days'",
    );
    await usage.reserve(aiOther, otherSid, "test");
    expect(
      (await db.query("SELECT 1 FROM trevvos_todo.ai_usage")).rowCount,
    ).toBe(1);
    await db.query("DELETE FROM trevvos_todo.ai_usage");
  });
  it("shares AI limits between backend replicas", async () => {
    const replica = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    try {
      const db = app.get(DatabaseService);
      expect(replica.get(DatabaseService)).not.toBe(db);
      await db.query("DELETE FROM trevvos_todo.ai_usage");
      const session = async (id: string) => {
        const sid = randomUUID();
        await db.query(
          "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
          [sid, id],
        );
        return sid;
      };
      const a = await session(aiOther),
        b = await session(owner);
      vi.stubEnv("AI_SUGGESTIONS_DAILY_USER_LIMIT", "5");
      vi.stubEnv("AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT", "7");
      const services = [
        app.get(FlowAiUsageService),
        replica.get(FlowAiUsageService),
      ];
      const burst = async (user: string, sid: string) =>
        (
          await Promise.allSettled(
            Array.from({ length: 12 }, (_, n) =>
              services[n % 2].reserve(user, sid, "test"),
            ),
          )
        ).filter((r) => r.status === "fulfilled").length;
      expect(await burst(aiOther, a)).toBe(5);
      expect(await burst(owner, b)).toBe(2);
      expect(
        (await db.query("SELECT 1 FROM trevvos_todo.ai_usage")).rowCount,
      ).toBe(7);
      await db.query("DELETE FROM trevvos_todo.ai_usage");
    } finally {
      await replica.close();
    }
  });
  it("keeps lists working while the AI provider hangs and fails", async () => {
    const http = request(app.getHttpServer());
    const db = app.get(DatabaseService);
    const sid = randomUUID();
    await db.query(
      "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [sid, aiOther],
    );
    const auth =
      "Bearer " + (await app.get(AccessTokenService).issue(aiOther, sid));
    vi.stubEnv("AI_SUGGESTIONS_ENABLED", "true");
    vi.stubEnv("OPENAI_API_KEY", "fake-test-key");
    let fail!: (error: Error) => void;
    let called!: () => void;
    const started = new Promise<void>((resolve) => (called = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        called();
        return new Promise((_, reject) => (fail = reject));
      }),
    );
    const pending = http
      .post("/ai/suggestions/list-items")
      .set("Authorization", auth)
      .send({ title: "x", type: "task", locale: "pt-BR", existingItems: [] })
      .then((response) => response);
    await started;
    const root = "/v1/todo/shared-lists";
    const lists = await Promise.all(
      Array.from({ length: 8 }, () =>
        http.post(root).set("Authorization", auth).send({ title: "Lista" }),
      ),
    );
    expect(lists.map((r) => r.status)).toEqual(Array(8).fill(201));
    await http
      .post(root + "/" + lists[0].body.id + "/items")
      .set("Authorization", auth)
      .send({ text: "Item" })
      .expect(201);
    fail(new Error("provider down"));
    expect((await pending).status).toBe(502);
    expect(
      (
        await db.query<{ status: string }>(
          "SELECT status FROM trevvos_todo.ai_usage WHERE user_id=$1",
          [aiOther],
        )
      ).rows,
    ).toEqual([{ status: "FAILED" }]);
    await http.get(root).set("Authorization", auth).expect(200);
    await db.query("DELETE FROM trevvos_todo.ai_usage");
  });
});
