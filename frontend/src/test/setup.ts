import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// Without Vitest globals mode, RTL's automatic cleanup is not registered.
// Clean up between tests so each render gets a fresh document.
afterEach(() => {
  cleanup();
});
