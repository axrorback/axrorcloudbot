import type { Language, Price } from "@/api/types";

// Browsers often ship no Uzbek month names and print "2026 M12 24" instead.
const MONTHS: Record<Language, string[]> = {
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

const month = (date: Date, language: Language) => MONTHS[language][date.getMonth()]!;

/** "24-dekabr, 2026" in Uzbek, "24 December 2026" in English. */
export function formatDate(iso: string, language: Language) {
  const date = new Date(iso);
  const name = month(date, language);
  return language === "uz"
    ? `${date.getDate()}-${name}, ${date.getFullYear()}`
    : `${date.getDate()} ${name} ${date.getFullYear()}`;
}

export function formatDateTime(iso: string, language: Language) {
  const date = new Date(iso);
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const name = month(date, language);
  return language === "uz" ? `${date.getDate()}-${name}, ${time}` : `${date.getDate()} ${name}, ${time}`;
}

/** For calendar days without a time, such as "2022-03-01". */
export function formatMonth(day: string, language: Language) {
  const [year, number] = day.split("-").map(Number) as [number, number];
  const name = MONTHS[language][number - 1]!;
  return language === "uz" ? `${year}-yil ${name}` : `${name} ${year}`;
}

export function formatPrice({ amount, currency }: Price) {
  const [whole = "0", cents = ""] = amount.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  return `${grouped}${Number(cents) ? `.${cents}` : ""}\u00a0${currency}`;
}

export function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}
