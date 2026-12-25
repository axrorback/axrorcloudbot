// Mirrors services/go-api/api/openapi.yaml and docs/openapi/identity.yaml.

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export type Permission =
  | "dashboard.view"
  | "users.view"
  | "users.block"
  | "users.role"
  | "articles.write"
  | "articles.publish"
  | "articles.delete"
  | "taxonomy.manage"
  | "content.manage"
  | "tickets.view"
  | "tickets.reply"
  | "tickets.assign"
  | "logs.view"
  | "system.view"
  | "settings.manage";

export type Role = "user" | "support_manager" | "editor" | "admin" | "super_admin";

export interface Me {
  id: string;
  display_name: string;
  username: string | null;
  role: Role;
  permissions: Permission[];
}

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  user: Me;
}

export interface Session {
  id: string;
  client: string;
  created_at: string;
  rotated_at: string | null;
  expires_at: string;
  ip: string | null;
  user_agent: string;
  current: boolean;
}

export interface AdminUser {
  id: string;
  display_name: string;
  first_name: string;
  last_name: string;
  username: string | null;
  telegram_id: number | null;
  telegram_username: string;
  telegram_language: string;
  is_premium: boolean;
  photo_url: string;
  role: Role;
  status: "active" | "blocked";
  blocked_reason: string;
  can_receive_messages: boolean;
  date_joined: string;
  last_activity: string | null;
  last_login: string | null;
}

export interface Staff {
  id: string;
  display_name: string;
  role: Role;
  permissions: Permission[];
}

export interface RoleInfo {
  role: Role;
  permissions: Permission[];
}

export interface Term {
  id: string;
  name: string;
  slug: string;
}

export interface Category extends Term {
  description: string;
  position: number;
  article_count: number;
}

export interface Tag extends Term {
  article_count: number;
}

export interface Price {
  amount: string;
  currency: string;
}

export interface Seo {
  title: string;
  description: string;
  keywords: string;
}

export type Visibility = "public" | "members" | "private";
export type ArticleStatus = "draft" | "scheduled" | "published";

export interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_url: string;
  cover_media_id: string | null;
  category: Term | null;
  tags: Term[];
  author: { id: string; name: string };
  visibility: Visibility;
  featured: boolean;
  protected: boolean;
  price: Price | null;
  reading_minutes: number;
  reading_override: boolean;
  view_count: number;
  status: ArticleStatus;
  published_at: string | null;
  scheduled_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  seo: Seo;
  content_html?: string;
}

export interface ArticleInput {
  title: string;
  slug: string;
  excerpt: string;
  content_html: string;
  cover_media_id: string | null;
  category_id: string | null;
  tag_ids: string[];
  visibility: Visibility;
  featured: boolean;
  protected: boolean;
  price: Price | null;
  reading_minutes: number | null;
  seo: Seo;
  version: number;
}

export interface ArticlePreview extends Article {
  content_html: string;
  toc: { id: string; text: string; level: number }[];
}

export interface Media {
  id: string;
  kind: "image" | "video" | "audio";
  original_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
  in_use: boolean;
  path: string;
  url: string;
}

export interface Experience {
  id?: string;
  company: string;
  title: string;
  location: string;
  url: string;
  started_on: string;
  ended_on: string | null;
  description: string;
}

export interface Education {
  id?: string;
  institution: string;
  degree: string;
  field: string;
  start_year: number;
  end_year: number | null;
  description: string;
}

export interface Skill {
  id?: string;
  name: string;
  kind: "language" | "technology" | "skill";
  level: number | null;
}

export interface Project {
  id?: string;
  title: string;
  summary: string;
  url: string;
  repo_url: string;
  technologies: string[];
  image_media_id: string | null;
  image_url: string;
  featured: boolean;
}

export interface Profile {
  full_name: string;
  headline: string;
  bio_html: string;
  avatar_media_id: string | null;
  avatar_url: string;
  location: string;
  email: string;
  telegram_username: string;
  website: string;
  experiences: Experience[];
  education: Education[];
  skills: Skill[];
  projects: Project[];
}

export const LINK_KINDS = ["github", "linkedin", "website", "telegram", "youtube", "x", "instagram", "project", "other"] as const;

export interface SiteLink {
  id?: string;
  title: string;
  url: string;
  kind: (typeof LINK_KINDS)[number];
  description: string;
}

export type TicketStatus = "new" | "in_review" | "in_progress" | "waiting_for_user" | "answered" | "closed" | "rejected";
export type TicketPriority = "low" | "normal" | "high" | "urgent";

export interface Ticket {
  id: string;
  number: string;
  subject: string;
  category: string;
  status: TicketStatus;
  priority: TicketPriority;
  created_at: string;
  last_message_at: string;
  closed_at: string | null;
}

export interface AdminTicket extends Ticket {
  user: { id: string; name: string };
  assignee: { id: string; name: string } | null;
}

export interface Attachment {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
}

export interface TicketMessage {
  id: string;
  author_kind: "user" | "staff" | "event";
  author_name: string;
  body: string;
  internal: boolean;
  attachments: Attachment[];
  created_at: string;
}

export interface AdminTicketDetail extends AdminTicket {
  messages: TicketMessage[];
}

export interface DayCount {
  day: string;
  count: number;
}

export interface Activity {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  resource_type: string;
  resource_id: string;
  ip: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Dashboard {
  days: number;
  users: {
    total: number;
    active: number;
    active_today: number;
    new: number;
    blocked: number;
    registrations: DayCount[];
  } | null;
  articles: { total: number; published: number; draft: number; scheduled: number; views: number; views_period: number };
  tickets: { total: number; new: number; pending: number; answered: number; by_status: Partial<Record<TicketStatus, number>> };
  views_per_day: DayCount[];
  tickets_per_day: DayCount[];
  popular: { id: string; title: string; slug: string; views: number }[];
  recent_activity: Activity[];
}

export interface UserActivity {
  tickets: Ticket[];
  ticket_count: number;
  reading: { article: { id: string; title: string }; progress: number; last_read_at: string }[];
  reading_count: number;
  bookmark_count: number;
  last_article_at: string | null;
  completed_count: number;
}

export interface SystemEvent {
  id: string;
  level: "info" | "warning" | "error";
  source: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface Usage {
  used_bytes: number;
  total_bytes: number;
  percent: number;
}

export interface SystemHealth {
  checked_at: string;
  services: { name: string; status: "ok" | "degraded" | "error" | "disabled"; latency_ms: number; detail: string }[];
  backup: {
    enabled: boolean;
    state: string;
    error: string | null;
    started_at: string | null;
    finished_at: string | null;
    last_success_at: string | null;
    last_verified_at: string | null;
    next_run_at: string | null;
    file: string;
    size_bytes: number;
    encrypted: boolean;
    offsite: boolean;
    retention_days: number;
  };
  database_size_bytes: number;
  cpu_percent: number;
  memory: Usage;
  disk: Usage;
  uptime_seconds: number;
  recent_errors: SystemEvent[];
  recent_events: SystemEvent[];
}

export interface Settings {
  block_selection: boolean;
  block_context_menu: boolean;
  block_shortcuts: boolean;
  watermark_enabled: boolean;
  watermark_template: string;
  watermark_opacity: number;
}
