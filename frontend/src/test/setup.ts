import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom does not implement native dialog opening or closing.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };

// Without Vitest globals mode, RTL's automatic cleanup is not registered.
// Clean up between tests so each render gets a fresh document.
afterEach(() => {
  cleanup();
});
