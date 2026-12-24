import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { setAccessToken } from "@/api/client";
import { createQueryClient } from "@/app/queryClient";
import { routes } from "@/app/routes";
import { useSession } from "@/stores/session";
import { tokens } from "./server";

/** Renders the whole application at an address, with real routes and API client. */
export function renderApp(path: string) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, client };
}

export function signIn() {
  setAccessToken("token-1");
  useSession.setState({ status: "member", user: tokens().user });
}
