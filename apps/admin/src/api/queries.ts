import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { query, request } from "./client";
import { API, ID } from "./hooks";
import type {
  Activity,
  AdminTicket,
  AdminTicketDetail,
  AdminUser,
  Article,
  ArticlePreview,
  Category,
  Dashboard,
  Media,
  Page,
  Profile,
  RoleInfo,
  Session,
  Settings,
  SiteLink,
  Staff,
  SystemEvent,
  SystemHealth,
  Tag,
  UserActivity,
} from "./types";

type Filters = Record<string, string | number | undefined>;

const get = <T,>(key: unknown[], path: string) =>
  queryOptions({ queryKey: key, queryFn: ({ signal }) => request<T>(path, { signal }) });

const list = <T,>(name: string, path: string, filters: Filters) =>
  queryOptions({
    queryKey: [name, filters],
    queryFn: ({ signal }) => request<Page<T>>(path + query({ page_size: 25, ...filters }), { signal }),
    placeholderData: keepPreviousData,
  });

export const dashboardQuery = (days: number) => ({
  ...get<Dashboard>(["dashboard", days], `${API}/dashboard?days=${days}`),
  placeholderData: keepPreviousData,
});
export const articlesQuery = (filters: Filters) => list<Article>("articles", `${API}/articles`, filters);
export const articleQuery = (id: string) => ({
  ...get<Article>(["article", id], `${API}/articles/${id}`),
  // The editor owns the text while it is open; a refetch must not replace it.
  staleTime: 0,
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});
export const previewQuery = (id: string) => get<ArticlePreview>(["preview", id], `${API}/articles/${id}/preview`);
export const categoriesQuery = get<{ items: Category[] }>(["categories"], `${API}/categories`);
export const tagsQuery = get<{ items: Tag[] }>(["tags"], `${API}/tags`);
export const mediaQuery = (filters: Filters) => list<Media>("media", `${API}/media`, { page_size: 30, ...filters });
export const profileQuery = { ...get<Profile>(["profile"], "/api/v1/profile"), refetchOnWindowFocus: false };
export const linksQuery = { ...get<{ items: SiteLink[] }>(["links"], "/api/v1/links"), refetchOnWindowFocus: false };
export const ticketsQuery = (filters: Filters) => ({
  ...list<AdminTicket>("tickets", `${API}/tickets`, filters),
  refetchInterval: 60_000,
});
export const ticketQuery = (id: string) => ({
  ...get<AdminTicketDetail>(["ticket", id], `${API}/tickets/${id}`),
  refetchInterval: 20_000,
});
export const usersQuery = (filters: Filters) => list<AdminUser>("users", `${ID}/admin/users`, filters);
export const userQuery = (id: string) => get<AdminUser>(["user", id], `${ID}/admin/users/${id}`);
export const userActivityQuery = (id: string) => get<UserActivity>(["user-activity", id], `${API}/users/${id}/activity`);
export const staffQuery = get<Staff[]>(["staff"], `${ID}/admin/staff`);
export const rolesQuery = get<RoleInfo[]>(["roles"], `${ID}/admin/roles`);
export const sessionsQuery = get<Page<Session>>(["sessions"], `${ID}/me/sessions`);
export const logsQuery = (filters: Filters) => list<Activity>("logs", `${API}/activity-logs`, filters);
export const healthQuery = { ...get<SystemHealth>(["health"], `${API}/system/health`), refetchInterval: 15_000 };
export const eventsQuery = (filters: Filters) => list<SystemEvent>("events", `${API}/system/events`, filters);
export const settingsQuery = { ...get<Settings>(["settings"], `${API}/settings`), refetchOnWindowFocus: false };
