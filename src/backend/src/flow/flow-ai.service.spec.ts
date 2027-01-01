import { describe, expect, it, vi, afterEach } from "vitest";
import { FlowAiService, sanitizeSuggestions } from "./flow-ai.service.js";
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
    await expect(
      new FlowAiService().suggest({
        title: "Test",
        type: "task",
        locale: "pt-BR",
        existingItems: [],
      }),
    ).rejects.toMatchObject({ status: 503 });
  });
  it("sanitizes mocked provider results", async () => {
    vi.stubEnv("AI_SUGGESTIONS_ENABLED", "true");
    vi.stubEnv("OPENAI_API_KEY", "fake-test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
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
    await expect(
      new FlowAiService().suggest({
        title: "Compras",
        type: "shopping",
        locale: "pt-BR",
        existingItems: ["pao"],
      }),
    ).resolves.toEqual({ suggestions: ["Leite"] });
  });
});
