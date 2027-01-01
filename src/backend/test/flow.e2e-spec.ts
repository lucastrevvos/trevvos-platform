import { randomUUID } from "node:crypto";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { DatabaseService } from "../src/database/database.service.js";
import { AccessTokenService } from "../src/identity/auth/access-token.service.js";
describe("Flow HTTP contract (isolated test database)", () => {
  let app: INestApplication;
  const owner = randomUUID(),
    editor = randomUUID(),
    viewer = randomUUID(),
    stranger = randomUUID(),
    user = randomUUID();
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
    const db = app.get(DatabaseService);
    for (const id of [owner, editor, viewer, stranger, user]) {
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
          [[owner, editor, viewer, stranger, user]],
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
          [[owner, editor, viewer, stranger, user]],
        );
        await tx.query(
          "DELETE FROM identity.sessions WHERE user_id=ANY($1::uuid[])",
          [[owner, editor, viewer, stranger, user]],
        );
        await tx.query("DELETE FROM identity.users WHERE id=ANY($1::uuid[])", [
          [owner, editor, viewer, stranger, user],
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
});
