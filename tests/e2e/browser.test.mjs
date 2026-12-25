// The two sites in a real browser: the owner writes, a reader reads and asks, the owner answers.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { env, initData } from "./api.mjs";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const run = Date.now().toString(36);
const title = `Brauzer sinovi ${run}`;
const reader = { id: 800_000_000 + (Date.now() % 10_000_000), first_name: "Dilnoza", username: `dilnoza_${run}`, language_code: "uz" };

let browser, admin, phone;
const problems = [];

/** Telegram's SDK is replaced by the launch data it would provide. */
async function telegramPage(user) {
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  const data = JSON.stringify(initData(user));
  await context.route("https://telegram.org/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.Telegram = { WebApp: { initData: ${data}, colorScheme: "light", ready() {}, expand() {}, onEvent() {}, offEvent() {}, openLink() {}, openTelegramLink() {} } };`,
    }),
  );
  const page = await context.newPage();
  await page.goto(`${env.site}/#tgWebAppData=1`);
  return page;
}

function watch(page, name) {
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && problems.push(`${name}: ${message.text()}`));
}

before(async () => {
  browser = await chromium.launch();
  admin = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  phone = await telegramPage(reader);
  watch(admin, "admin");
  watch(phone, "mini app");
});
after(() => browser?.close());

describe("browser", () => {
  it("writes and publishes an article with the editor", async () => {
    await admin.goto(`${env.admin}/articles/new`);
    await admin.getByLabel("Login").fill(env.username);
    await admin.getByLabel("Parol").fill(env.password);
    await admin.getByRole("button", { name: "Kirish" }).click();
    await admin.getByLabel("Sarlavha", { exact: true }).fill(title);
    await admin.getByLabel("Qisqa tavsif").fill("Brauzerda yozilgan maqola.");
    await admin.locator(".ck-content").click();
    await admin.keyboard.type("## Kirish\nBu matn brauzerda yozildi.\n## Xulosa\nTamom.");
    await admin.getByRole("button", { name: "Chiqarish", exact: true }).click();
    await admin.getByText("Maqola chiqarildi").waitFor();
  });

  it("reads it on a phone, bookmarks it and changes the reading theme", async () => {
    await phone.getByRole("link", { name: "Maqolalar" }).first().click();
    await phone.getByRole("link", { name: title }).first().click();
    await phone.getByRole("heading", { name: title }).waitFor();
    await phone.getByText("Bu matn brauzerda yozildi.").waitFor();
    const width = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(width <= 0, "the page scrolls sideways");

    await phone.getByRole("button", { name: "O‘qish sozlamalari" }).click();
    await phone.getByText("Qorong‘i", { exact: true }).first().click();
    await phone.locator('article[data-theme="dark"], [data-theme="dark"] article, main [data-theme="dark"]').first().waitFor();
    await phone.keyboard.press("Escape");
    await phone.getByRole("button", { name: "Saqlab qo‘yish" }).click();
    await phone.getByRole("button", { name: "Saqlangan" }).waitFor();
    await phone.goto(`${env.site}/library#tgWebAppData=1`);
    await phone.getByRole("link", { name: title }).first().waitFor();
  });

  it("sends a request, which the owner answers", async () => {
    await phone.goto(`${env.site}/support/new#tgWebAppData=1`);
    await phone.getByLabel("Mavzu").fill(`Savol ${run}`);
    await phone.getByLabel("Batafsil").fill("Brauzerdan yuborilgan savol.");
    await phone.locator('input[type="file"]').setInputFiles({ name: "log.txt", mimeType: "text/plain", buffer: Buffer.from("salom") });
    await phone.getByRole("button", { name: "Yuborish" }).click();
    await phone.getByText("Brauzerdan yuborilgan savol.").waitFor();
    await phone.getByText("log.txt").waitFor();

    await admin.getByRole("link", { name: /Murojaatlar/ }).first().click();
    await admin.getByRole("link", { name: new RegExp(`Savol ${run}`) }).first().click();
    await admin.getByLabel("Javob matni").fill("Brauzerdan javob.");
    await admin.getByRole("button", { name: /yuborish/i }).click();
    await admin.getByText("Brauzerdan javob.").last().waitFor();
    await phone.reload();
    await phone.getByText("Brauzerdan javob.").waitFor();
  });

  it("shows no errors in the console", () => assert.deepEqual(problems, []));
});
