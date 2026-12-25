import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { query, request } from "./client";
import type {
  ArticleCard,
  ArticleDetail,
  CountedTerm,
  HistoryItem,
  Home,
  Page,
  Profile,
  SiteLink,
  Ticket,
  TicketDetail,
} from "./types";

const API = "/api/v1";

export interface ArticleFilters {
  q?: string;
  category?: string;
  tag?: string;
  featured?: boolean;
  sort?: "latest" | "popular";
}

const nextPage = (last: Page<unknown>) =>
  last.page * last.page_size < last.total ? last.page + 1 : undefined;

export const homeQuery = queryOptions({
  queryKey: ["home"],
  queryFn: ({ signal }) => request<Home>(`${API}/home`, { signal }),
});

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: ({ signal }) => request<Profile>(`${API}/profile`, { signal }),
});

export const linksQuery = queryOptions({
  queryKey: ["links"],
  queryFn: ({ signal }) => request<{ items: SiteLink[] }>(`${API}/links`, { signal }),
});

export const categoriesQuery = queryOptions({
  queryKey: ["categories"],
  queryFn: ({ signal }) => request<{ items: CountedTerm[] }>(`${API}/categories`, { signal }),
});

export const tagsQuery = queryOptions({
  queryKey: ["tags"],
  queryFn: ({ signal }) => request<{ items: CountedTerm[] }>(`${API}/tags`, { signal }),
});

export const articlesQuery = (filters: ArticleFilters) =>
  infiniteQueryOptions({
    queryKey: ["articles", filters],
    queryFn: ({ pageParam, signal }) =>
      request<Page<ArticleCard>>(`${API}/articles${query({ ...filters, page: pageParam, page_size: 12 })}`, {
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });

export const articleQuery = (slug: string) =>
  queryOptions({
    queryKey: ["article", slug],
    queryFn: ({ signal }) => request<ArticleDetail>(`${API}/articles/${encodeURIComponent(slug)}`, { signal }),
    // Image addresses in the body are signed and expire after about an hour.
    staleTime: 30 * 60_000,
  });

export const bookmarksQuery = infiniteQueryOptions({
  queryKey: ["bookmarks"],
  queryFn: ({ pageParam, signal }) =>
    request<Page<ArticleCard>>(`${API}/me/bookmarks${query({ page: pageParam })}`, { signal }),
  initialPageParam: 1,
  getNextPageParam: nextPage,
});

export const historyQuery = infiniteQueryOptions({
  queryKey: ["history"],
  queryFn: ({ pageParam, signal }) =>
    request<Page<HistoryItem>>(`${API}/me/history${query({ page: pageParam })}`, { signal }),
  initialPageParam: 1,
  getNextPageParam: nextPage,
});

export const ticketsQuery = infiniteQueryOptions({
  queryKey: ["tickets"],
  queryFn: ({ pageParam, signal }) =>
    request<Page<Ticket>>(`${API}/tickets${query({ page: pageParam })}`, { signal }),
  initialPageParam: 1,
  getNextPageParam: nextPage,
});

export const ticketQuery = (id: string) =>
  queryOptions({
    queryKey: ["ticket", id],
    queryFn: ({ signal }) => request<TicketDetail>(`${API}/tickets/${encodeURIComponent(id)}`, { signal }),
    refetchInterval: 20_000,
  });

function refreshArticles(client: QueryClient) {
  for (const key of ["home", "articles", "bookmarks", "history"]) {
    void client.invalidateQueries({ queryKey: [key] });
  }
}

export function useBookmark(article: Pick<ArticleCard, "id" | "slug">) {
  const client = useQueryClient();
  const key = articleQuery(article.slug).queryKey;
  return useMutation({
    mutationFn: (on: boolean) =>
      request<void>(`${API}/me/bookmarks/${article.id}`, { method: on ? "PUT" : "DELETE" }),
    onMutate: async (on) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData(key);
      client.setQueryData(key, (old) => old && { ...old, bookmarked: on });
      return { before };
    },
    onError: (_error, _on, context) => client.setQueryData(key, context?.before),
    onSuccess: () => refreshArticles(client),
  });
}

export const recordView = (slug: string) =>
  request<void>(`${API}/articles/${encodeURIComponent(slug)}/view`, { method: "POST" });

export const saveProgress = (id: string, progress: number) =>
  request<void>(`${API}/me/history/${id}`, { method: "PUT", body: { progress } });

export function useClearHistory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<void>(`${API}/me/history`, { method: "DELETE" }),
    onSuccess: () => refreshArticles(client),
  });
}

function form(fields: Record<string, string>, files: File[]) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  for (const file of files) data.append("files", file);
  return data;
}

function useTicketMutation<T>(run: (input: T) => Promise<TicketDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (ticket) => {
      client.setQueryData(ticketQuery(ticket.id).queryKey, ticket);
      void client.invalidateQueries({ queryKey: ["tickets"] });
    },
  });
}

export const useCreateTicket = () =>
  useTicketMutation(({ fields, files }: { fields: Record<string, string>; files: File[] }) =>
    request<TicketDetail>(`${API}/tickets`, { method: "POST", body: form(fields, files) }),
  );

export const useReply = (id: string) =>
  useTicketMutation(({ body, files }: { body: string; files: File[] }) =>
    request<TicketDetail>(`${API}/tickets/${id}/messages`, { method: "POST", body: form({ body }, files) }),
  );

export const useCloseTicket = (id: string) =>
  useTicketMutation(() => request<TicketDetail>(`${API}/tickets/${id}/close`, { method: "POST" }));
