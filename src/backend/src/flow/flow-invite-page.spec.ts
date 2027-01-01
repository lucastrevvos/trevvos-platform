import { describe, expect, it } from "vitest";
import { flowInviteWebLink, isFlowInviteToken, renderFlowInvitePage } from "./flow-invite-page.js";

const token = "A".repeat(32);
describe("public Flow invite page", () => {
  it("accepts only the generated token format", () => {
    expect(isFlowInviteToken(token)).toBe(true);
    for (const invalid of ["", "A".repeat(31), "A".repeat(33), "x<script>", token + "\n"]) {
      expect(isFlowInviteToken(invalid)).toBe(false);
      expect(() => renderFlowInvitePage(invalid, "nonce")).toThrow();
    }
  });
  it("builds links for the configured HTTPS origin", () => {
    expect(flowInviteWebLink(token, "https://flow.example.com/")).toBe("https://flow.example.com/flow/invite/" + token);
    expect(flowInviteWebLink(token)).toBe("https://api.trevvos.com.br/flow/invite/" + token);
    for (const origin of ["http://example.com", "https://user@example.com", "https://example.com/path", "https://example.com/?x=1"]) {
      expect(() => flowInviteWebLink(token, origin)).toThrow();
    }
  });
  it("offers explicit deep link, manual token and store fallback", () => {
    const html = renderFlowInvitePage(token, "nonce");
    expect(html).toContain('href="todolistrevvos://todo/invite/' + token + '"');
    expect(html).toContain("<code>" + token + "</code>");
    expect(html).toContain("com.lucasamaral.todolistrevvos");
    expect(html).not.toContain("<script");
  });
});
