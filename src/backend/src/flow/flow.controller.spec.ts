import { describe, it, expect, vi } from "vitest";
import { FlowController } from "./flow.controller.js";
import type { FlowService } from "./flow.service.js";
import type { AccessTokenService } from "../identity/auth/access-token.service.js";
const id = "5912d07b-60d1-4307-a073-b712d96355e9";
function setup() {
  const flow = {
    legacyGuest: vi.fn(async () => id),
    accountGuest: vi.fn(async () => "account-guest"),
    lists: vi.fn(async () => []),
  };
  const tokens = { verify: vi.fn(async () => ({ sub: "account" })) };
  return {
    flow,
    tokens,
    controller: new FlowController(
      flow as unknown as FlowService,
      tokens as unknown as AccessTokenService,
    ),
  };
}
describe("Flow credentials", () => {
  it("supports a valid legacy UUID", async () => {
    const { controller, flow } = setup();
    await controller.lists({ headers: {} }, id);
    expect(flow.legacyGuest).toHaveBeenCalledWith(id);
  });
  it("rejects missing or invalid guest header", async () => {
    const { controller } = setup();
    await expect(
      controller.lists({ headers: {} }, "invalid"),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("uses verified account rather than supplied guest", async () => {
    const { controller, flow } = setup();
    await controller.lists({ headers: { authorization: "Bearer token" } }, id);
    expect(flow.accountGuest).toHaveBeenCalledWith("account");
    expect(flow.legacyGuest).not.toHaveBeenCalled();
    expect(flow.lists).toHaveBeenCalledWith("account-guest");
  });
  it("never falls back after invalid bearer", async () => {
    const { controller, tokens, flow } = setup();
    tokens.verify.mockRejectedValueOnce(new Error());
    await expect(
      controller.lists({ headers: { authorization: "Bearer invalid" } }, id),
    ).rejects.toMatchObject({ status: 401 });
    expect(flow.legacyGuest).not.toHaveBeenCalled();
  });
});
