// Mirrors services/go-api/api/openapi.yaml and docs/openapi/identity.yaml.

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface User {
  id: string;
  display_name: string;
  first_name: string;
  last_name: string;
  username: string | null;
  telegram_username: string;
  photo_url: string;
  role: string;
  language: Language;
}

export type Language = "uz" | "en";

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  user: User;
}

export interface Term {
  id: string;
  name: string;
  slug: string;
}

export interface CountedTerm extends Term {
  article_count: number;
}

export interface Price {
  amount: string;
  currency: string;
}

export interface ArticleCard {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_url: string;
  category: Term | null;
  tags: Term[];
  author: { id: string; name: string };
  visibility: "public" | "members" | "private";
  locked: boolean;
  featured: boolean;
  price: Price | null;
  reading_minutes: number;
  view_count: number;
  published_at: string | null;
  updated_at: string;
  bookmarked: boolean;
  progress: number;
}

export interface Heading {
  id: string;
  text: string;
  level: number;
}

export interface Protection {
  block_selection: boolean;
  block_context_menu: boolean;
  block_shortcuts: boolean;
  watermark: { text: string; opacity: number } | null;
}

export interface ArticleLink {
  title: string;
  slug: string;
}

export interface ArticleDetail extends ArticleCard {
  content_html: string;
  toc: Heading[];
  seo: { title: string; description: string; keywords: string };
  protection: Protection | null;
  previous: ArticleLink | null;
  next: ArticleLink | null;
  related: ArticleCard[];
}

export interface HistoryItem {
  article: ArticleCard;
  progress: number;
  last_read_at: string;
}

export interface Project {
  id: string;
  title: string;
  summary: string;
  url: string;
  repo_url: string;
  technologies: string[];
  image_url: string;
  featured: boolean;
}

export interface Profile {
  full_name: string;
  headline: string;
  bio_html: string;
  avatar_url: string;
  location: string;
  email: string;
  telegram_username: string;
  website: string;
  experiences: {
    id: string;
    company: string;
    title: string;
    location: string;
    url: string;
    started_on: string;
    ended_on: string | null;
    description: string;
  }[];
  education: {
    id: string;
    institution: string;
    degree: string;
    field: string;
    start_year: number;
    end_year: number | null;
    description: string;
  }[];
  skills: { id: string; name: string; kind: "language" | "technology" | "skill"; level: number | null }[];
  projects: Project[];
}

export interface SiteLink {
  id: string;
  title: string;
  url: string;
  kind: string;
  description: string;
}

export interface Update {
  kind: "article" | "project" | "link";
  title: string;
  slug: string;
  url: string;
  at: string;
}

export interface Home {
  profile: { full_name: string; headline: string; avatar_url: string; location: string };
  featured: ArticleCard[];
  latest: ArticleCard[];
  projects: Project[];
  updates: Update[];
}

/** Limits the server enforces too; checking here saves a pointless upload. */
export const MAX_ATTACHMENTS = 5;

export const TICKET_CATEGORIES = [
  "programming",
  "django_python",
  "go",
  "devops",
  "infrastructure",
  "collaboration",
  "app_issue",
  "general",
  "other",
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export type TicketStatus =
  | "new"
  | "in_review"
  | "in_progress"
  | "waiting_for_user"
  | "answered"
  | "closed"
  | "rejected";

export type TicketPriority = "low" | "normal" | "high" | "urgent";

export interface Ticket {
  id: string;
  number: string;
  subject: string;
  category: TicketCategory;
  status: TicketStatus;
  priority: TicketPriority;
  created_at: string;
  last_message_at: string;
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
  attachments: Attachment[];
  created_at: string;
}

export interface TicketDetail extends Ticket {
  messages: TicketMessage[];
}

export interface ReadingPreferences {
  theme: "light" | "dark" | "system";
  font_family: "serif" | "sans" | "mono" | "system";
  font_size: number;
  line_height: number;
  paragraph_spacing: number;
  content_width: number;
  text_align: "left" | "justify";
  background_color: string | null;
  text_color: string | null;
  accent_color: string | null;
}
