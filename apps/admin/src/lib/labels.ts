// The admin panel is used by the owner's team, so its interface is in Uzbek only.
import type { ArticleStatus, Permission, Role, TicketPriority, TicketStatus, Visibility } from "@/api/types";

export const ROLES: Record<Role, string> = {
  user: "Foydalanuvchi",
  support_manager: "Murojaatlar menejeri",
  editor: "Muharrir",
  admin: "Administrator",
  super_admin: "Bosh administrator",
};

export const PERMISSIONS: Record<Permission, string> = {
  "dashboard.view": "Umumiy ko‘rinish",
  "users.view": "Foydalanuvchilarni ko‘rish",
  "users.block": "Bloklash",
  "users.role": "Rol berish",
  "articles.write": "Maqola yozish",
  "articles.publish": "Maqola chiqarish",
  "articles.delete": "Maqola o‘chirish",
  "taxonomy.manage": "Bo‘lim va teglar",
  "content.manage": "Profil va havolalar",
  "tickets.view": "Murojaatlarni ko‘rish",
  "tickets.reply": "Javob yozish",
  "tickets.assign": "Mas’ul tayinlash",
  "logs.view": "Harakatlar jurnali",
  "system.view": "Tizim holati",
  "settings.manage": "Sozlamalar",
};

export const ARTICLE_STATUS: Record<ArticleStatus, string> = {
  draft: "Qoralama",
  scheduled: "Rejalashtirilgan",
  published: "Chiqarilgan",
};

export const VISIBILITY: Record<Visibility, string> = {
  public: "Hamma uchun",
  members: "A’zolar uchun",
  private: "Yopiq (faqat jamoa)",
};

export const TICKET_STATUS: Record<TicketStatus, string> = {
  new: "Yangi",
  in_review: "Ko‘rib chiqilmoqda",
  in_progress: "Jarayonda",
  waiting_for_user: "Mijoz javobi kutilmoqda",
  answered: "Javob berilgan",
  closed: "Yopilgan",
  rejected: "Rad etilgan",
};

export const TICKET_PRIORITY: Record<TicketPriority, string> = {
  low: "Past",
  normal: "Oddiy",
  high: "Yuqori",
  urgent: "Shoshilinch",
};

export const TICKET_CATEGORY: Record<string, string> = {
  programming: "Dasturlash",
  django_python: "Django / Python",
  go: "Go",
  devops: "DevOps",
  infrastructure: "Infratuzilma",
  collaboration: "Hamkorlik",
  app_issue: "Ilova muammosi",
  general: "Umumiy",
  other: "Boshqa",
};

export const ACTIONS: Record<string, string> = {
  "article.created": "Maqola yaratdi",
  "article.updated": "Maqolani tahrirladi",
  "article.published": "Maqolani chiqardi",
  "article.unpublished": "Maqolani qoralamaga qaytardi",
  "article.scheduled": "Maqolani rejalashtirdi",
  "article.deleted": "Maqolani o‘chirdi",
  "category.created": "Bo‘lim qo‘shdi",
  "category.updated": "Bo‘limni o‘zgartirdi",
  "category.deleted": "Bo‘limni o‘chirdi",
  "tag.created": "Teg qo‘shdi",
  "tag.updated": "Tegni o‘zgartirdi",
  "tag.deleted": "Tegni o‘chirdi",
  "media.uploaded": "Fayl yukladi",
  "media.deleted": "Faylni o‘chirdi",
  "content.profile_updated": "Profilni yangiladi",
  "content.links_updated": "Havolalarni yangiladi",
  "settings.updated": "Sozlamalarni o‘zgartirdi",
  "ticket.created": "Murojaat yubordi",
  "ticket.user_message": "Murojaatga yozdi",
  "ticket.answered": "Murojaatga javob berdi",
  "ticket.replied": "Murojaatga javob berdi",
  "ticket.note_added": "Ichki izoh qoldirdi",
  "ticket.assigned": "Mas’ul tayinladi",
  "ticket.status_changed": "Murojaat holatini o‘zgartirdi",
  "ticket.priority_changed": "Murojaat muhimligini o‘zgartirdi",
  "auth.login": "Tizimga kirdi",
  "auth.login_failed": "Kirishga urinish muvaffaqiyatsiz",
  "auth.logout": "Tizimdan chiqdi",
  "user.created": "Xodim qo‘shdi",
  "user.blocked": "Foydalanuvchini blokladi",
  "user.unblocked": "Blokdan chiqardi",
  "user.role_changed": "Rolni o‘zgartirdi",
  "user.credentials_set": "Kirish ma’lumotini belgiladi",
  "user.password_changed": "Parolni o‘zgartirdi",
};

export const SERVICES: Record<string, string> = {
  platform_api: "Platforma API (Go)",
  identity_api: "Hisoblar xizmati (Django)",
  postgresql: "PostgreSQL",
  redis: "Redis",
  telegram_bot: "Telegram bot",
  media_storage: "Fayllar ombori",
  platform_worker: "Platforma fon vazifalari",
  identity_worker: "Hisoblar fon vazifalari",
  backup: "Zaxira nusxa",
};

export const ERRORS: Record<string, string> = {
  network: "Server bilan aloqa yo‘q. Internetni tekshirib, qayta urinib ko‘ring.",
  invalid_credentials: "Login yoki parol noto‘g‘ri.",
  account_blocked: "Bu hisob bloklangan.",
  rate_limited: "Juda ko‘p urinish. Birozdan keyin qayta urinib ko‘ring.",
  forbidden: "Bu amal uchun ruxsatingiz yo‘q.",
  unauthenticated: "Sessiya tugagan. Qaytadan kiring.",
  conflict: "Holat allaqachon o‘zgargan yoki bunday nom band. Sahifani yangilab, qayta urinib ko‘ring.",
  not_found: "Topilmadi. Ehtimol, o‘chirilgan.",
  file_too_large: "Fayl hajmi juda katta.",
  unsupported_media_type: "Bu turdagi fayl qabul qilinmaydi.",
  dependency_unavailable: "Yordamchi xizmat javob bermayapti. Birozdan keyin urinib ko‘ring.",
};
