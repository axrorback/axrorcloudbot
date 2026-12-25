import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { setAccessToken } from "@/api/client";
import { useSession } from "@/stores/session";
import { server } from "./server";

// jsdom does not implement these browser features.
window.matchMedia = (query: string) =>
  ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};

// CKEditor measures the page and needs a real browser; tests/e2e covers it.
vi.mock("@/features/editor/RichEditor", () => ({
  default: ({ label, initial, onChange }: { label: string; initial: string; onChange: (html: string) => void }) => (
    <textarea aria-label={label} defaultValue={initial} onChange={(event) => onChange(event.target.value)} />
  ),
}));

configure({ asyncUtilTimeout: 5000 }); // busy CI machines need more than the default second

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  localStorage.clear();
  setAccessToken(null);
  useSession.setState({ user: null });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
