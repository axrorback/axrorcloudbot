// End-to-end checks through the public addresses. Needs the stack of compose.yml
// plus tests/e2e/compose.yml and an account from create_superadmin; see README.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { call, env, initData, must, signIn, signInAdmin } from "./api.mjs";
import { png, upload } from "./seed.mjs";

const run = Date.now().toString(36);
const person = (offset, name) => ({ id: 700_000_000 + (Date.now() % 10_000_000) + offset, first_name: name, username: `${name.toLowerCase()}_${run}`, language_code: "uz" });
const aziz = person(1, "Aziz");
const malika = person(2, "Malika");

const article = (change) => ({
  title: `Test ${run}`, slug: "", excerpt: "Tavsif", content_html: "<p>Maxfiy matn</p>", cover_media_id: null, category_id: null, tag_ids: [],
  visibility: "public", featured: false, protected: false, price: null, reading_minutes: null, seo: { title: "", description: "", keywords: "" }, version: 0, ...change,
});

let admin, azizToken, malikaToken;
const asAdmin = (path, method = "GET", json) => must(env.admin, `/api/v1/admin${path}`, { method, token: admin, json });

async function until(check, message, seconds = 20) {
  for (let end = Date.now() + seconds * 1000; Date.now() < end; ) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  assert.fail(message);
}
const messagesTo = async (id) => (await (await fetch(`${env.telegram}/test/sent`)).json()).filter((message) => message.chat_id === String(id));
const write = (from, text) => fetch(`${env.telegram}/test/message`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, text }) });

function ticketForm(fields = {}, file) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ subject: `Savol ${run}`, category: "devops", priority: "normal", description: "Yordam kerak", ...fields })) form.set(key, value);
  if (file) form.append("files", new Blob([file.data]), file.name);
  return form;
}

before(async () => {
  [admin, azizToken, malikaToken] = await Promise.all([signInAdmin(), signIn(aziz), signIn(malika)]);
});

describe("sign-in", () => {
  it("refuses changed, expired and unsigned Telegram data", async () => {
    const login = (init_data) => call(env.site, "/identity/v1/auth/telegram/miniapp", { method: "POST", json: { init_data } });
    const changed = new URLSearchParams(initData(aziz));
    changed.set("user", JSON.stringify({ ...aziz, id: 1 }));
    assert.equal((await login(changed.toString())).status, 401);
    assert.equal((await login(initData(aziz, 1_600_000_000))).status, 401);
    assert.equal((await login(`user=${encodeURIComponent(JSON.stringify(aziz))}`)).status, 401);
  });

  it("does not accept a user token in the admin API, or a made-up token anywhere", async () => {
    assert.equal((await call(env.admin, "/api/v1/admin/dashboard", { token: azizToken })).status, 403);
    assert.equal((await call(env.admin, "/identity/v1/admin/users", { token: azizToken })).status, 403);
    const [header, , signature] = azizToken.split(".");
    const forged = [header, Buffer.from(JSON.stringify({ sub: "x", role: "super_admin", exp: 9e9 })).toString("base64url"), signature].join(".");
    assert.equal((await call(env.admin, "/api/v1/admin/dashboard", { token: forged })).status, 401);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${azizToken.split(".")[1]}.`;
    assert.equal((await call(env.site, "/api/v1/me/bookmarks", { token: none })).status, 401);
  });
});

describe("network boundary", () => {
  it("hides administration on the public site and internal APIs everywhere", async () => {
    assert.equal((await call(env.site, "/api/v1/admin/dashboard", { token: admin })).status, 404);
    assert.equal((await call(env.site, "/identity/v1/auth/admin/login", { method: "POST", json: {} })).status, 404);
    for (const base of [env.site, env.admin])
      for (const path of ["/internal/v1/users/resolve", "/identity/internal/v1/x", "/api/internal/x", "/api/v1/../../internal/v1/x", "/api/readyz"])
        assert.equal((await call(base, path)).status, 404, base + path);
  });

  it("sends security headers", async () => {
    for (const base of [env.site, env.admin]) {
      const { headers } = await fetch(base);
      assert.match(headers.get("content-security-policy"), /default-src 'self'.*object-src 'none'/);
      assert.equal(headers.get("x-content-type-options"), "nosniff");
      assert.doesNotMatch(headers.get("server"), /\d/);
    }
    assert.equal((await fetch(env.admin)).headers.get("x-frame-options"), "DENY");
  });
});

describe("articles", () => {
  it("gives the text only to people who may read it", async () => {
    const members = await asAdmin("/articles", "POST", article({ title: `Azolar ${run}`, visibility: "members" }));
    const hidden = await asAdmin("/articles", "POST", article({ title: `Yopiq ${run}`, visibility: "private" }));
    const draft = await asAdmin("/articles", "POST", article({ title: `Qoralama ${run}` }));
    await asAdmin(`/articles/${members.id}/publish`, "POST");
    await asAdmin(`/articles/${hidden.id}/publish`, "POST");

    const guest = await must(env.site, `/api/v1/articles/${members.slug}`);
    assert.equal(guest.locked, true);
    assert.doesNotMatch(JSON.stringify(guest), /Maxfiy matn/);
    assert.match((await must(env.site, `/api/v1/articles/${members.slug}`, { token: azizToken })).content_html, /Maxfiy matn/);
    for (const slug of [hidden.slug, draft.slug])
      for (const token of [undefined, azizToken]) {
        const answer = await call(env.site, `/api/v1/articles/${slug}`, { token });
        assert.equal(answer.status, 404);
        assert.doesNotMatch(JSON.stringify(answer.body), /Maxfiy/);
      }
    const found = await must(env.site, `/api/v1/articles?q=${run}`);
    assert.deepEqual(found.items.map((item) => item.slug), [members.slug]);
  });

  it("removes scripts on save and protects media with signatures", async () => {
    const media = await upload(admin, "rasm.png", png(20, 20, [0, 0, 0], [255, 255, 255]));
    const saved = await asAdmin("/articles", "POST", article({
      title: `Rasm ${run}`,
      content_html: `<h2>Bir</h2><p onclick="x()">a</p><script>x()</script><img src="${media.path}" onerror="x()"><a href="javascript:x()">b</a>`,
    }));
    await asAdmin(`/articles/${saved.id}/publish`, "POST");
    const { content_html } = await must(env.site, `/api/v1/articles/${saved.slug}`);
    assert.doesNotMatch(content_html, /script|onclick|onerror/i);
    const signed = /src="([^"]+)"/.exec(content_html)[1].replaceAll("&amp;", "&");
    assert.equal((await fetch(env.site + signed)).status, 200);
    assert.equal((await fetch(env.site + media.path)).status, 403);
    assert.equal((await fetch(env.site + signed.replace(/sig=.{4}/, "sig=AAAA"))).status, 403);
  });

  it("refuses files that are not what they claim to be", async () => {
    for (const [name, data] of [["x.png", "<script>alert(1)</script>"], ["x.svg", "<svg onload='x()'/>"], ["x.html", "<b>x</b>"], ["../../x.php", "<?php"]]) {
      const form = new FormData();
      form.set("files", new Blob([data], { type: "image/png" }), name);
      const { status } = await call(env.admin, "/api/v1/admin/media", { method: "POST", token: admin, form });
      assert.ok([400, 415, 422].includes(status), `${name}: ${status}`);
    }
  });

  it("publishes scheduled articles on time", async () => {
    const later = await asAdmin("/articles", "POST", article({ title: `Reja ${run}` }));
    await asAdmin(`/articles/${later.id}/schedule`, "POST", { publish_at: new Date(Date.now() + 3000).toISOString() });
    assert.equal((await call(env.site, `/api/v1/articles/${later.slug}`)).status, 404);
    await until(async () => (await call(env.site, `/api/v1/articles/${later.slug}`)).status === 200, "the scheduled article was not published", 90);
  });
});

describe("support", () => {
  it("keeps tickets private and notifies both sides through the bot", async () => {
    await write(aziz, "/start");
    const [hello] = await until(async () => { const list = await messagesTo(aziz.id); return list.length && list; }, "the bot did not answer /start");
    assert.match(hello.text, /Aziz/);

    const ticket = await must(env.site, "/api/v1/tickets", { method: "POST", token: azizToken, form: ticketForm({ priority: "high" }, { name: "xato.log", data: "panic: boom" }) });
    const file = ticket.messages[0].attachments[0];
    assert.equal(file.original_name, "xato.log");
    await until(async () => (await messagesTo(process.env.TELEGRAM_ADMIN_ID)).some((message) => message.text.includes(ticket.number)), "the owner was not told about the ticket");

    assert.equal((await call(env.site, `/api/v1/tickets/${ticket.id}`, { token: malikaToken })).status, 404);
    assert.equal((await call(env.site, `/api/v1/tickets/${ticket.id}`)).status, 401);
    assert.equal((await call(env.site, `/api/v1/attachments/${file.id}`, { token: malikaToken })).status, 404);
    assert.equal((await call(env.site, `/api/v1/attachments/${file.id}`)).status, 401);
    assert.equal((await must(env.site, `/api/v1/attachments/${file.id}`, { token: azizToken })), "panic: boom");

    const answer = (body, internal) => {
      const form = new FormData();
      form.set("body", body);
      form.set("internal", String(internal));
      return must(env.admin, `/api/v1/admin/tickets/${ticket.id}/messages`, { method: "POST", token: admin, form });
    };
    await answer("Ichki fikr", true);
    await answer("Konfiguratsiyani tekshiring", false);
    await until(async () => (await messagesTo(aziz.id)).some((message) => message.text.includes("Konfiguratsiyani")), "the user was not told about the answer");
    const seen = await must(env.site, `/api/v1/tickets/${ticket.id}`, { token: azizToken });
    assert.equal(seen.status, "answered");
    assert.doesNotMatch(JSON.stringify(seen), /Ichki fikr/);
    assert.ok(!(await messagesTo(aziz.id)).some((message) => message.text.includes("Ichki fikr")));
  });

  it("limits how many tickets one person can send", async () => {
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await call(env.site, "/api/v1/tickets", { method: "POST", token: malikaToken, form: ticketForm() })).status);
    assert.equal(statuses[0], 201);
    assert.ok(statuses.some((status) => status === 429 || status === 409), String(statuses));
  });
});

describe("staff", () => {
  it("limits each role, and closes sessions when an account is blocked", async () => {
    const username = `support-${run}`;
    const password = "a-long-test-password-1";
    const created = await must(env.admin, "/identity/v1/admin/staff", { method: "POST", token: admin, json: { first_name: "Yordam", username, password, role: "support_manager" } });
    const { access_token } = await must(env.admin, "/identity/v1/auth/admin/login", { method: "POST", json: { username, password } });
    const as = (path, method, json) => call(env.admin, path, { token: access_token, method, json }).then(({ status }) => status);
    assert.equal(await as("/api/v1/admin/tickets"), 200);
    assert.equal(await as("/api/v1/admin/articles"), 403);
    assert.equal(await as("/api/v1/admin/articles", "POST", article()), 403);
    assert.equal(await as("/api/v1/admin/settings"), 403);
    assert.equal(await as("/api/v1/admin/activity-logs"), 403);
    assert.equal(await as(`/identity/v1/admin/users/${created.id}/role`, "PATCH", { role: "super_admin" }), 403);

    await must(env.admin, `/identity/v1/admin/users/${created.id}/block`, { method: "POST", token: admin, json: { reason: "test" } });
    await until(async () => (await as("/api/v1/admin/tickets")) >= 401, "a blocked account kept its access", 5);
    assert.ok((await call(env.admin, "/identity/v1/auth/admin/login", { method: "POST", json: { username, password } })).status >= 401);
  });

  it("slows down password guessing", async () => {
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await call(env.admin, "/identity/v1/auth/admin/login", { method: "POST", json: { username: `nobody-${run}`, password: "wrong-password" } })).status);
    assert.equal(statuses[0], 401);
    assert.equal(statuses.at(-1), 429);
  });

  it("records what happened and reports real health", async () => {
    // Entries from Django arrive through a queue.
    const logs = await until(async () => {
      const answer = await asAdmin("/activity-logs?page_size=100");
      const actions = new Set(answer.items.map((item) => item.action));
      return ["article.published", "ticket.replied", "user.blocked"].every((action) => actions.has(action)) && answer;
    }, "an action is missing from the activity log");
    assert.doesNotMatch(JSON.stringify(logs), /password-1|wrong-password/);
    const health = await asAdmin("/system/health");
    const broken = health.services.filter((service) => service.status === "error");
    assert.deepEqual(broken, []);
    assert.ok(health.backup.last_verified_at);
  });
});
