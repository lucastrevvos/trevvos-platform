import { describe, expect, it, vi, afterEach } from "vitest";
import { aiLimit, type FlowAiUsageService } from "./flow-ai-usage.service.js";
import { FlowAiService, sanitizeSuggestions } from "./flow-ai.service.js";
const usage = () => ({
  reserve: vi.fn(async () => "usage-id"),
  complete: vi.fn(async () => {}),
});
const service = (u = usage()) =>
  new FlowAiService(u as unknown as FlowAiUsageService);
describe("Flow AI", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("deduplicates accents, case and existing items", () =>
    expect(
      sanitizeSuggestions(["PÃO", "Leite", "leite", 0, "  Ovos  "], ["pao"]),
    ).toEqual(["Leite", "Ovos"]));
  it("limits suggestions and length", () => {
    const values = sanitizeSuggestions(
      ["a".repeat(130), ...Array.from({ length: 9 }, (_, i) => "item " + i)],
      [],
    );
    expect(values.length).toBe(7);
    expect(values[0].length).toBe(120);
  });
  it("fails closed when disabled", async () => {
    vi.stubEnv("AI_SUGGESTIONS_ENABLED", "false");
    const u = usage();
    await expect(
      service(u).suggest(
        { title: "Test", type: "task", locale: "pt-BR", existingItems: [] },
        "user",
        "session",
      ),
    ).rejects.toMatchObject({ status: 503 });
    expect(u.reserve).not.toHaveBeenCalled();
  });
  it("sanitizes mocked provider results", async () => {
    vi.stubEnv("AI_SUGGESTIONS_ENABLED", "true");
    vi.stubEnv("OPENAI_API_KEY", "fake-test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          usage: { prompt_tokens: 90, completion_tokens: 12 },
          choices: [
            {
              message: {
                content: JSON.stringify({
                  suggestions: ["Pão", "Leite", "leite"],
                }),
              },
            },
          ],
        }),
      })),
    );
    const u = usage();
    await expect(
      service(u).suggest(
        {
          title: "Compras",
          type: "shopping",
          locale: "pt-BR",
          existingItems: ["pao"],
        },
        "user",
        "session",
      ),
    ).resolves.toEqual({ suggestions: ["Leite"] });
    expect(u.reserve).toHaveBeenCalledWith("user", "session", "gpt-4o-mini");
    expect(u.complete).toHaveBeenCalledWith("usage-id", true, {
      input: 90,
      output: 12,
    });
  });
  it("records provider failures and never calls the provider over the limit", async () => {
    vi.stubEnv("AI_SUGGESTIONS_ENABLED", "true");
    vi.stubEnv("OPENAI_API_KEY", "fake-test-key");
    const fetchMock = vi.fn(async () => ({ ok: false, status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const dto = { title: "x", type: "task", locale: "pt-BR", existingItems: [] };
    const u = usage();
    await expect(service(u).suggest(dto, "u", "s")).rejects.toMatchObject({
      status: 502,
    });
    expect(u.complete).toHaveBeenCalledWith("usage-id", false, {
      input: null,
      output: null,
    });
    u.reserve.mockRejectedValueOnce(new Error("limit"));
    await expect(service(u).suggest(dto, "u", "s")).rejects.toThrow("limit");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("never treats an invalid limit as unlimited", () => {
    expect(aiLimit(undefined, 20)).toBe(20);
    expect(aiLimit("-1", 20)).toBe(20);
    expect(aiLimit("Infinity", 20)).toBe(20);
    expect(aiLimit("0", 20)).toBe(0);
    expect(aiLimit("7", 20)).toBe(7);
  });
});
