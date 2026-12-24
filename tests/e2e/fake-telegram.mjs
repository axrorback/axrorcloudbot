// A stand-in for api.telegram.org: records what the bot sends and hands it test updates.
import http from "node:http";

const sent = [];
const updates = [];
let nextUpdate = 1;
let nextMessage = 1;
let waiting = () => {};
const blocked = new Set();

const bot = {
  id: 123456789,
  is_bot: true,
  first_name: "Test",
  username: "axrorcloudbot",
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_guest_queries: false,
  supports_inline_queries: false,
  needs_inline_query_location: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  has_topic_sidebar: false,
  can_manage_bots: false,
  supports_join_request_queries: false,
};

async function fields(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const type = request.headers["content-type"] ?? "";
  if (!body.length) return {};
  if (type.includes("json")) return JSON.parse(body.toString());
  if (type.includes("multipart") && !body.includes("form-data")) return {}; // aiogram sends an empty multipart body for getMe
  return Object.fromEntries(await new Response(body, { headers: { "content-type": type } }).formData());
}

async function api(method, data) {
  if (method === "getMe") return bot;
  if (method === "getWebhookInfo") return { url: "", has_custom_certificate: false, pending_update_count: 0 };
  if (method === "getUpdates") {
    const offset = Number(data.offset ?? 0);
    while (updates.length && updates[0].update_id < offset) updates.shift();
    if (!updates.length) {
      await new Promise((resolve) => {
        waiting = resolve;
        setTimeout(resolve, Math.min(Number(data.timeout ?? 0), 10) * 1000);
      });
    }
    return updates;
  }
  if (method === "sendMessage") {
    if (blocked.has(String(data.chat_id))) return { error: { error_code: 403, description: "Forbidden: bot was blocked by the user" } };
    const id = nextMessage++;
    sent.push({ chat_id: String(data.chat_id), text: data.text, reply_markup: data.reply_markup ? JSON.parse(data.reply_markup) : null });
    return { message_id: id, date: Math.floor(Date.now() / 1000), chat: { id: Number(data.chat_id), type: "private" }, text: data.text };
  }
  return true;
}

http
  .createServer(async (request, response) => {
    const reply = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const { pathname } = new URL(request.url, "http://telegram");
    if (pathname === "/test/sent") return reply(200, sent);
    if (pathname === "/test/block") {
      blocked.add(String((await fields(request)).chat_id));
      return reply(200, {});
    }
    if (pathname === "/test/message") {
      const { from, text } = await fields(request);
      const entities = text.startsWith("/") ? [{ type: "bot_command", offset: 0, length: text.split(" ")[0].length }] : undefined;
      updates.push({
        update_id: nextUpdate++,
        message: { message_id: nextMessage++, date: Math.floor(Date.now() / 1000), from: { is_bot: false, ...from }, chat: { id: from.id, type: "private", first_name: from.first_name }, text, entities },
      });
      waiting();
      return reply(200, {});
    }
    const match = /^\/bot([^/]+)\/(\w+)$/.exec(pathname);
    if (!match) return reply(404, { ok: false, error_code: 404, description: "Not Found" });
    if (match[1] !== process.env.TELEGRAM_BOT_TOKEN) return reply(401, { ok: false, error_code: 401, description: "Unauthorized" });
    const result = await api(match[2], await fields(request));
    if (result?.error) return reply(result.error.error_code, { ok: false, ...result.error });
    reply(200, { ok: true, result });
  })
  .listen(8099, "0.0.0.0");
