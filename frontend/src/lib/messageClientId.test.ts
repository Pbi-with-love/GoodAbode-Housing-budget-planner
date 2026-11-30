import { afterEach, expect, it, vi } from "vitest";
import { messageClientId } from "./messageClientId";
afterEach(() => vi.unstubAllGlobals());
it("supports the HTTP course VM where randomUUID may be unavailable", () => {
  const original = crypto;
  vi.stubGlobal("crypto", { getRandomValues: original.getRandomValues.bind(original) });
  expect(messageClientId()).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  expect(messageClientId()).not.toBe(messageClientId());
});
