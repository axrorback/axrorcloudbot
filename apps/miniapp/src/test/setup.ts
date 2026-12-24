import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { setAccessToken } from "@/api/client";
import { DEFAULTS, usePreferences } from "@/stores/preferences";
import { useSession } from "@/stores/session";
import { server } from "./server";

// jsdom does not implement these browser features.
window.matchMedia = (query: string) =>
  ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
window.scrollTo = vi.fn() as typeof window.scrollTo;
Element.prototype.scrollIntoView = vi.fn();
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};

configure({ asyncUtilTimeout: 5000 }); // busy CI machines need more than the default second

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete window.Telegram;
  setAccessToken(null);
  useSession.setState({ status: "guest", user: null });
  usePreferences.setState({ language: "uz", reading: DEFAULTS, changedAt: 0 });
});
afterAll(() => server.close());
