import { describe, it, expect, vi } from "vitest";
import { FlowController } from "./flow.controller.js";
import type { FlowService } from "./flow.service.js";

function setup() {
  const flow = {
    accountGuest: vi.fn(async () => "account-guest"),
    lists: vi.fn(async () => []),
  };
  return {
    flow,
    controller: new FlowController(flow as unknown as FlowService),
  };
}
describe("Flow credentials", () => {
  it("uses the verified user assigned by the guard", async () => {
    const { controller, flow } = setup();
    await controller.lists({
      headers: {},
      auth: { userId: "account", sessionId: "session" },
    });
    expect(flow.accountGuest).toHaveBeenCalledWith("account", "session");
    expect(flow.lists).toHaveBeenCalledWith("account-guest");
  });
  it("rejects missing authentication even if invoked directly", async () => {
    const { controller, flow } = setup();
    await expect(controller.lists({ headers: {} })).rejects.toMatchObject({
      status: 401,
    });
    expect(flow.accountGuest).not.toHaveBeenCalled();
  });
});
