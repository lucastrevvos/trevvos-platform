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
  });
  afterAll(async () => {
    if (!app) return;
    try {
      const db = app.get(DatabaseService);
      await db.transaction(async (tx) => {
        const linked = await tx.query<{ guest_id: string }>(
          "DELETE FROM trevvos_todo.account_links WHERE user_id=$1 RETURNING guest_id",
          [user],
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
      });
    } finally {
      await app.close();
    }
  });
  it("supports guest collaboration, absolute PATCH, version conflict and account isolation", async () => {
    const http = request(app.getHttpServer()),
      root = "/v1/todo/shared-lists";
    await http.get(root).expect(400);
    const created = await http
      .post(root)
      .set("X-Guest-Id", owner)
      .send({ title: "Compras" })
      .expect(201);
    const list = root + "/" + created.body.id;
    const item = await http
      .post(list + "/items")
      .set("X-Guest-Id", owner)
      .send({ text: "Leite" })
      .expect(201);
    const invite = await http
      .post(list + "/invites")
      .set("X-Guest-Id", owner)
      .send({ role: "EDITOR", maxUses: 1 })
      .expect(201);
    const join = "/v1/todo/invites/" + invite.body.token + "/join";
    await http.post(join).set("X-Guest-Id", editor).expect(201);
    await http.post(join).set("X-Guest-Id", editor).expect(201);
    await http.post(join).set("X-Guest-Id", stranger).expect(403);
    const updated = await http
      .patch(list + "/items/" + item.body.id)
      .set("X-Guest-Id", editor)
      .send({ isDone: true, version: 1 })
      .expect(200);
    expect(updated.body).toMatchObject({ isDone: true, version: 2 });
    await http
      .patch(list + "/items/" + item.body.id)
      .set("X-Guest-Id", owner)
      .send({ isDone: false, version: 1 })
      .expect(409);
    const view = await http
      .post(list + "/invites")
      .set("X-Guest-Id", owner)
      .send({ role: "VIEWER" })
      .expect(201);
    await http
      .post("/v1/todo/invites/" + view.body.token + "/join")
      .set("X-Guest-Id", viewer)
      .expect(201);
    await http
      .post(list + "/items")
      .set("X-Guest-Id", viewer)
      .send({ text: "x" })
      .expect(403);
    await http
      .get(list + "/items")
      .set("X-Guest-Id", stranger)
      .expect(403);
    const token = await app.get(AccessTokenService).issue(user, randomUUID());
    await http
      .get(root)
      .set("Authorization", "Bearer " + token)
      .set("X-Guest-Id", owner)
      .expect(200, []);
    await http
      .get(root)
      .set("Authorization", "Bearer invalid")
      .set("X-Guest-Id", owner)
      .expect(401);
  });
});
