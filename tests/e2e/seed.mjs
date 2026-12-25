// Fills a TEST stack with content through the public API. Never run it against production.
import { deflateSync } from "node:zlib";
import { env, must, signInAdmin } from "./api.mjs";

/** A small gradient PNG, so tests need no binary files in the repository. */
export function png(width, height, from, to) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc = (bytes) => ~bytes.reduce((c, byte) => crcTable[(c ^ byte) & 255] ^ (c >>> 8), ~0) >>> 0;
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2 + 0.12 * Math.sin((x - y) / 40);
      for (let c = 0; c < 3; c++) rows[y * (width * 3 + 1) + 1 + x * 3 + c] = Math.max(0, Math.min(255, from[c] + (to[c] - from[c]) * t));
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function upload(token, name, bytes) {
  const form = new FormData();
  form.set("files", new Blob([bytes], { type: "image/png" }), name);
  return must(env.admin, "/api/v1/admin/media", { method: "POST", token, form });
}

const body = (image) => `
<p>Har bir so‘rov uchun yangi ulanish ochish qimmat: PostgreSQL har safar alohida jarayon yaratadi. Ulanishlar havzasi shu xarajatni bir marta to‘laydi.</p>
<h2>Muammo</h2>
<p>Yuk oshganda xizmat <strong>too many clients already</strong> xatosini bera boshlaydi. Sababi odatda sekin so‘rov emas, balki nazoratsiz ulanishlardir.</p>
<figure class="image"><img src="${image}" alt="Kutish vaqtining o‘sishi"><figcaption>Yuk ortishi bilan kutish vaqti qanday o‘zgaradi</figcaption></figure>
<h2>Havzani sozlash</h2>
<p>Go tilida <a href="https://github.com/jackc/pgx">pgx</a> kutubxonasi havzani o‘zi boshqaradi:</p>
<pre><code class="language-go">config, err := pgxpool.ParseConfig(dsn)
if err != nil {
	return nil, fmt.Errorf("parse dsn: %w", err)
}
config.MaxConns = 20 // baza chegarasidan oshmasin
pool, err := pgxpool.NewWithConfig(ctx, config)</code></pre>
<h3>Qancha ulanish kerak?</h3>
<figure class="table"><table><thead><tr><th>Yadro</th><th>MaxConns</th><th>p95, ms</th></tr></thead><tbody><tr><td>2</td><td>10</td><td>18</td></tr><tr><td>4</td><td>20</td><td>11</td></tr></tbody></table></figure>
<blockquote><p>Ko‘proq ulanish har doim ham tezroq degani emas.</p></blockquote>
<h2>Xulosa</h2>
<ul><li>Chegarani aniq belgilang.</li><li>Kutish vaqtini o‘lchang.</li></ul>`;

export async function seed() {
  const token = await signInAdmin();
  const admin = (path, method, json) => must(env.admin, `/api/v1/admin${path}`, { method, token, json });
  const cover = await upload(token, "cover.png", png(1200, 600, [11, 110, 91], [205, 226, 170]));
  const second = await upload(token, "chart.png", png(900, 500, [28, 90, 166], [225, 236, 240]));
  const avatar = await upload(token, "avatar.png", png(400, 400, [60, 72, 88], [180, 200, 190]));
  const backend = await admin("/categories", "POST", { name: "Backend" });
  const devops = await admin("/categories", "POST", { name: "DevOps" });
  const go = await admin("/tags", "POST", { name: "go" });
  const postgres = await admin("/tags", "POST", { name: "postgresql" });

  const publish = async (article) => {
    const created = await admin("/articles", "POST", {
      visibility: "public", tag_ids: [], excerpt: "", featured: false, protected: false, price: null,
      seo: { title: "", description: "", keywords: "" }, version: 0, ...article,
    });
    return admin(`/articles/${created.id}/publish`, "POST");
  };
  await publish({ title: "Docker tarmoqlari qanday ishlaydi", excerpt: "Bridge tarmog‘i, nomlar va xizmatlarni bir-biridan ajratish.", content_html: body(second.path), category_id: devops.id });
  await publish({ title: "Loglarni o‘qiladigan qilish", excerpt: "Tuzilmali loglar va so‘rov identifikatori.", content_html: body(second.path), category_id: devops.id, tag_ids: [go.id] });
  await publish({ title: "Tranzaksiya darajalari amalda", excerpt: "Read committed qachon yetarli, qachon yetarli emas.", content_html: body(second.path), category_id: backend.id, tag_ids: [postgres.id], visibility: "members", cover_media_id: second.id, price: { amount: "49000", currency: "UZS" } });
  await publish({ title: "Go va PostgreSQL: ulanishlar havzasi", excerpt: "Yuk ostida barqaror ishlaydigan ulanishlar havzasini sozlash va uni o‘lchash.", content_html: body(second.path), category_id: backend.id, tag_ids: [go.id, postgres.id], cover_media_id: cover.id, featured: true });
  await publish({ title: "Himoyalangan maqola", excerpt: "Nusxalashdan himoya va suv belgisi.", content_html: body(second.path), category_id: backend.id, protected: true, featured: true });

  await admin("/profile", "PUT", {
    full_name: "Test Muallif", headline: "Backend va infratuzilma muhandisi", bio_html: "<p>Bu profil test muhitida yaratilgan.</p>",
    avatar_media_id: avatar.id, location: "Toshkent", email: "", telegram_username: "example_author", website: "https://example.com",
    experiences: [
      { company: "Namuna MChJ", title: "Yetakchi muhandis", location: "Toshkent", url: "", started_on: "2022-03-01", ended_on: null, description: "To‘lovsiz xizmatlar va ichki platforma." },
      { company: "Misol Studio", title: "Backend dasturchi", location: "", url: "", started_on: "2019-06-01", ended_on: "2022-02-01", description: "" },
    ],
    education: [{ institution: "Namuna universiteti", degree: "Bakalavr", field: "Kompyuter injiniringi", start_year: 2015, end_year: 2019, description: "" }],
    skills: [
      { name: "Go", kind: "language", level: 4 }, { name: "Python", kind: "language", level: 5 },
      { name: "PostgreSQL", kind: "technology", level: 4 }, { name: "Docker", kind: "technology", level: 4 },
      { name: "API loyihalash", kind: "skill", level: null },
    ],
    projects: [{ title: "Ochiq kutubxona", summary: "Navbatlar bilan ishlash uchun kichik kutubxona.", url: "https://example.com", repo_url: "https://example.com/repo", technologies: ["Go", "Redis"], image_media_id: second.id, featured: true }],
  });
  await admin("/links", "PUT", {
    items: [
      { title: "GitHub", url: "https://github.com/example", kind: "github", description: "" },
      { title: "Telegram kanal", url: "https://t.me/example", kind: "telegram", description: "Yangi maqolalar haqida xabarlar" },
    ],
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await seed();
  console.log("Test content created");
}
