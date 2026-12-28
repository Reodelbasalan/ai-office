#!/usr/bin/env node
/* AI Office: local dashboard server + small command line tool. No npm install, no database, no cloud.
   The bots' markdown files in work/ are the data. Run "node office.js help" for the commands. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), crypto = require("crypto"), { spawn } = require("child_process");

const ROOT = __dirname, APP = path.join(ROOT, "app"), WORK = path.join(ROOT, "work"), DATA = path.join(ROOT, "data");
const AGENTS = path.join(ROOT, ".claude", "agents"), CONFIG = path.join(ROOT, "office.config.json"), DEFAULTS = path.join(ROOT, "office.default.json");
const SKINS = ["ria", "zhenj", "dell", "bojo", "kath", "mina", "chibu", "kevin", "bboy", "meka", "hazel", "timo"];
const SPARE_SKINS = ["bboy", "meka", "hazel", "timo"];
const DEPTS = ["strategy", "creative", "social", "data", "lobby"];
const COLORS = ["#65A30D", "#B91C1C", "#6B21A8", "#166534", "#0369A1", "#BE185D", "#A16207", "#4338CA"];
const FOLDERS = { "00-briefings": ["ria", "briefing"], "01-plans": ["zhenj", "plan"], "02-briefs": ["dell", "brief"], "03-copy": ["bojo", "copy"], "04-ready-to-post": ["mina", "post"],
  "05-reports": ["chibu", "report"], "06-other": ["", "output"], "07-finance": ["kevin", "finance"], "08-edits": ["kath", "edit"] };
const STATUSES = ["for-review", "approved", "revise", "rejected", "ready", "posted", "done"];
const STATES = ["working", "waiting", "idle"];
const STALE_MS = 3 * 3600e3; // a bot left on "working" this long is shown as idle

const sha = s => crypto.createHash("sha1").update(s).digest("hex");
const readText = f => fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "");
function readJson(f, fallback) { try { return JSON.parse(readText(f)); } catch (e) { return fallback; } }
function writeFile(f, text) { // write + rename, so a reader never sees half a file
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + "." + process.pid + "." + crypto.randomBytes(3).toString("hex") + ".tmp"; fs.writeFileSync(tmp, text);
  for (let i = 0; ; i++) { try { fs.renameSync(tmp, f); return; } catch (e) { // Windows: file briefly open somewhere else
    if (i >= 20 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } }
}
class UserError extends Error {}

/* ---------- frontmatter ---------- */
function parseDoc(raw) {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), m = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text), meta = {};
  if (!m) return { meta, body: text, has: false };
  let key = null;
  m[1].split("\n").forEach(l => {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(l);
    if (kv) { key = kv[1]; meta[key] = unquote(kv[2]); }
    else if (key && /^\s+\S/.test(l)) meta[key] = ((/^[>|][+-]?$/.test(meta[key]) ? "" : meta[key]) + " " + l.trim()).trim();
  });
  return { meta, body: text.slice(m[0].length), has: true, head: m[1] };
}
function unquote(v) {
  v = v.trim();
  if (/^".*"$/.test(v)) { try { return String(JSON.parse(v)); } catch (e) { return v.slice(1, -1); } }
  if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  return v.replace(/\s+#.*$/, "").trim();
}
function setMeta(raw, patch) {
  const d = parseDoc(raw), lines = d.has ? d.head.split("\n") : [];
  Object.entries(patch).forEach(([k, v]) => {
    const i = lines.findIndex(l => l.startsWith(k + ":"));
    let n = 1; if (i >= 0) while (i + n < lines.length && /^\s+\S/.test(lines[i + n])) n++;
    if (v == null) { if (i >= 0) lines.splice(i, n); return; }
    const line = k + ": " + (/^[\w:.+-]+$/.test(v) ? v : JSON.stringify(v)); // quotes + newlines stay on one safe line
    if (i >= 0) lines.splice(i, n, line); else lines.push(line);
  });
  return "---\n" + lines.join("\n") + "\n---\n" + d.body;
}

/* ---------- bots ---------- */
function config() {
  const d = readJson(DEFAULTS, {}); let c = {};
  if (fs.existsSync(CONFIG)) { try { c = JSON.parse(readText(CONFIG)); } catch (e) { config.error = "office.config.json ay may maling format: " + e.message; } }
  return { name: c.name || d.name || "AI Office", owner: c.owner || d.owner || "Boss", brands: { ...d.brands, ...c.brands }, port: c.port || d.port || 4321, bots: { ...d.bots, ...c.bots } };
}
const titleCase = s => s.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const hex = (v, f) => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : f);
function glowOf(c) { return "#" + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.4 + 255 * 0.6).toString(16).padStart(2, "0")).join(""); }
function agentFiles() {
  let names = []; try { names = fs.readdirSync(AGENTS).filter(f => f.endsWith(".md")).sort(); } catch (e) {}
  return names.map(f => { let meta = {}; try { meta = parseDoc(readText(path.join(AGENTS, f))).meta; } catch (e) {} return { file: f, id: meta.name || "", desc: meta.description || "" }; });
}
function bots(cfg = config()) { // every valid file in .claude/agents gets a desk; the config only adds the look
  const files = agentFiles().filter(a => /^[a-z][a-z0-9-]{0,30}$/.test(a.id) && a.desc), order = Object.keys(cfg.bots);
  const seen = new Set(), list = files.filter(a => !seen.has(a.id) && seen.add(a.id));
  list.sort((a, b) => ((order.indexOf(a.id) + 1) || 999) - ((order.indexOf(b.id) + 1) || 999) || a.id.localeCompare(b.id));
  const used = new Set(list.map(a => (cfg.bots[a.id] || {}).skin).filter(Boolean));
  return list.map((a, i) => {
    const c = cfg.bots[a.id] || {}, color = hex(c.color, COLORS[i % COLORS.length]);
    let skin = SKINS.includes(c.skin) ? c.skin : null;
    if (!skin) { skin = SPARE_SKINS.find(s => !used.has(s)) || SKINS[1 + parseInt(sha(a.id).slice(0, 6), 16) % (SKINS.length - 1)]; used.add(skin); }
    return { id: a.id, name: String(c.name || titleCase(a.id)), role: String(c.role || a.desc.split(/[.,]/)[0].slice(0, 40)), color, glow: hex(c.glow, glowOf(color)), skin, dept: DEPTS.includes(c.dept) ? c.dept : "", emoji: String(c.emoji || ""), anims: ["idle", "walk"].filter(k => fs.existsSync(path.join(APP, "avatars", "anim", skin + "_" + k + ".json"))) };
  });
}
function office() { const c = config(), o = { name: String(c.name), owner: String(c.owner), brands: c.brands, bots: bots(c) }; o.stamp = sha(JSON.stringify(o)); return o; }

/* ---------- outputs (work/<folder>/*.md) ---------- */
const approvalFile = id => path.join(DATA, "approvals", sha(id) + ".json");
const bodyHash = body => sha(body.replace(/\s+$/, ""));
const cache = new Map();
function items() {
  const out = [];
  let folders = []; try { folders = fs.readdirSync(WORK, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith(".")).map(d => d.name); } catch (e) {}
  folders.forEach(dir => {
    let names = []; try { names = fs.readdirSync(path.join(WORK, dir)); } catch (e) {}
    names.filter(f => /\.md$/i.test(f) && !/^readme\.md$/i.test(f)).forEach(f => { try { out.push(item(dir + "/" + f)); } catch (e) { if (e.code !== "ENOENT") console.error("Hindi mabasa:", dir + "/" + f, e.message); } });
  });
  return out.sort((a, b) => b.created.localeCompare(a.created));
}
function item(id) {
  const file = path.join(WORK, ...id.split("/")), st = fs.statSync(file), k = st.mtimeMs + ":" + st.size; let c = cache.get(id);
  if (!c || c.k !== k) {
    const d = parseDoc(readText(file)), [dir, f] = id.split("/"), [bot, kind] = FOLDERS[dir] || ["", dir.replace(/^\d+-/, "")], m = d.meta;
    const heading = /^#{1,3}\s+(.+)$/m.exec(d.body), para = d.body.split(/\n\s*\n/).map(p => p.trim()).find(p => p && !/^[#|>\-*`\d]/.test(p));
    const date = m.created && !isNaN(new Date(m.created)) ? new Date(m.created) : st.birthtimeMs ? st.birthtime : st.mtime;
    c = { k, it: { id, bot: String(m.bot || bot).toLowerCase(), brand: m.brand || "", kind: m.kind || kind, title: m.title || (heading ? heading[1].replace(/[*_`]/g, "") : f.replace(/\.md$/i, "")), summary: m.summary || (para || "").replace(/[*_`]/g, "").slice(0, 220),
      body: d.body, note: m.note || "", file: "work/" + id, raw: STATUSES.includes(m.status) ? m.status : "for-review", created: date.toISOString(), hash: bodyHash(d.body) } };
    cache.set(id, c);
  }
  const it = { ...c.it }; it.status = it.raw;
  // "approved" only counts when the boss approved exactly this text (dashboard or the approve command). Edited after = back to review.
  if (it.raw === "approved" && (readJson(approvalFile(id), {}).hash !== it.hash)) { it.status = "for-review"; it.unverified = true; }
  delete it.raw; return it;
}
function resolveId(arg) {
  const p = String(arg || "").replace(/\\/g, "/").replace(/^\.\//, ""), rel = path.isAbsolute(p) ? path.relative(WORK, p).replace(/\\/g, "/") : p.replace(/^work\//, "");
  if (!/^[^/]+\/[^/]+\.md$/i.test(rel) || rel.split("/").some(s => s === ".." || s === ".")) throw new UserError("Hindi ito output file: " + arg + " (dapat work/<folder>/<file>.md)");
  if (!fs.existsSync(path.join(WORK, rel))) throw new UserError("Walang ganitong file: work/" + rel);
  return rel;
}
function review(id, status, note, seenHash) {
  if (!["approved", "revise", "rejected"].includes(status)) throw new UserError("bad status");
  note = String(note || "").trim().slice(0, 4000);
  if (status === "revise" && !note) throw new UserError("Kailangan ng note kapag revise.");
  const file = path.join(WORK, ...id.split("/")), raw = readText(file), hash = bodyHash(parseDoc(raw).body);
  if (seenHash && seenHash !== hash) throw new UserError("changed"); // the page showed an older text
  const now = new Date().toISOString();
  if (status === "approved") writeFile(approvalFile(id), JSON.stringify({ id, hash, at: now })); else fs.rmSync(approvalFile(id), { force: true });
  writeFile(file, setMeta(raw, { status, reviewedAt: now, note: note || null })); cache.delete(id);
  return item(id);
}

/* ---------- live status + team chat ---------- */
function setTeam(id, state, task) { writeFile(path.join(DATA, "team", id + ".json"), JSON.stringify({ state, task: String(task || "").slice(0, 200), at: new Date().toISOString() })); }
function team() {
  const t = {}; let names = []; try { names = fs.readdirSync(path.join(DATA, "team")).filter(f => f.endsWith(".json")); } catch (e) {}
  names.forEach(f => { const d = readJson(path.join(DATA, "team", f), null); if (!d) return; if (d.state === "working" && Date.now() - new Date(d.at) > STALE_MS) { d.state = "idle"; d.task = ""; } t[f.slice(0, -5)] = d; });
  return t;
}
const LOG = path.join(DATA, "activity.jsonl");
function say(bot, text, to, itemId) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), bot, text: String(text).slice(0, 600), ...(to ? { to } : {}), ...(itemId ? { item: itemId } : {}) }) + "\n");
}
function activity() {
  let raw = ""; try { raw = fs.readFileSync(LOG, "utf8"); } catch (e) { return []; }
  return raw.split("\n").map((l, i) => { try { return l ? { ...JSON.parse(l), seq: i + 1 } : null; } catch (e) { return null; } }).filter(Boolean).slice(-150);
}
function snapshot() {
  const list = items(), t = team();
  const pending = {}; list.forEach(i => { if (i.status === "for-review") pending[i.bot] = (pending[i.bot] || 0) + 1; });
  // a bot with outputs for review is "waiting" by itself, no command needed
  Object.entries(pending).forEach(([b, n]) => { if ((t[b] || {}).state !== "working") t[b] = { state: "waiting", task: n + (n > 1 ? " outputs" : " output") + " para sa approval mo" }; });
  Object.keys(t).forEach(b => { if (t[b].state === "waiting" && !pending[b]) t[b] = { state: "idle", task: "" }; });
  return { items: list, team: t, activity: activity() };
}

/* ---------- web server: this computer only ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8" };
function handler(req, res) {
  const send = (code, body, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }); res.end(body); };
  const json = (code, o) => send(code, JSON.stringify(o));
  try {
    const host = String(req.headers.host || "").replace(/:\d+$/, "");
    if (!["localhost", "127.0.0.1"].includes(host)) return json(403, { error: "local only" }); // blocks DNS rebinding
    const url = new URL(req.url, "http://localhost"), p = decodeURIComponent(url.pathname);
    if (req.method === "POST" && p === "/api/review") {
      const o = req.headers.origin; // other websites open in the same browser must not be able to approve
      if (req.headers["x-office"] !== "1" || (o && o !== "http://" + req.headers.host)) return json(403, { error: "forbidden" });
      const parts = []; let size = 0;
      req.on("data", c => { size += c.length; if (size <= 65536) parts.push(c); else if (!res.headersSent) { parts.length = 0; json(413, { error: "too big" }); } });
      req.on("end", () => { if (size > 65536) return;
        try { const b = JSON.parse(Buffer.concat(parts).toString("utf8")), id = resolveId(b.id), it = review(id, b.status, b.note, b.hash);
          say("boss", { approved: "Approved: ", revise: "Pa-revise: ", rejected: "Rejected: " }[b.status] + it.title + (b.status === "revise" ? " (" + it.note + ")" : ""), "", id); json(200, { ok: true });
        } catch (e) { json(e instanceof UserError || e instanceof SyntaxError ? 400 : 500, { error: e.message }); } });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(405, { error: "method" });
    if (p === "/api/ping") return json(200, { app: "ai-office", root: sha(ROOT) });
    if (p === "/api/config.js") return send(200, "window.OFFICE = " + JSON.stringify(office()).replace(/</g, "\\u003c") + ";", MIME[".js"]);
    if (p === "/api/state") {
      const s = snapshot(), stamp = sha(JSON.stringify(s)), configStamp = office().stamp;
      return json(200, stamp === url.searchParams.get("since") ? { same: true, stamp, configStamp } : { ...s, stamp, configStamp });
    }
    const file = path.normalize(path.join(APP, p === "/" ? "index.html" : p));
    if (!file.startsWith(APP + path.sep) || p.includes("\0")) return json(404, { error: "not found" });
    fs.readFile(file, (e, buf) => (e ? json(404, { error: "not found" }) : send(200, buf, MIME[path.extname(file).toLowerCase()] || "application/octet-stream")));
  } catch (e) { json(e instanceof URIError ? 400 : 500, { error: "error" }); }
}
function ping(port) { return new Promise(r => { http.get({ host: "127.0.0.1", port, path: "/api/ping", timeout: 1500 }, res => { let b = ""; res.on("data", c => b += c); res.on("end", () => { try { r(JSON.parse(b)); } catch (e) { r(null); } }); }).on("error", () => r(null)).on("timeout", function () { this.destroy(); r(null); }); }); }
function openBrowser(url) {
  const [cmd, args] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { const c = spawn(cmd, args, { stdio: "ignore", detached: true }); c.on("error", () => {}); c.unref(); } catch (e) {}
}
async function start(args) {
  const noOpen = args.includes("--no-open"), i = args.indexOf("--port"), first = +(i >= 0 ? args[i + 1] : config().port);
  if (!Number.isInteger(first) || first < 1024 || first > 65000) throw new UserError("Mali ang port. Pumili ng 1024 hanggang 65000.");
  for (let port = first; port < first + 20; port++) {
    const srv = http.createServer(handler);
    const err = await new Promise(r => { srv.once("error", r); srv.listen(port, "127.0.0.1", () => r(null)); });
    const url = "http://localhost:" + port;
    if (!err) { console.log(`\n  ${config().name} ay bukas na:  ${url}\n\n  Huwag isara ang window na ito habang ginagamit ang office.\n  Para isara: Ctrl + C\n`); if (config.error) console.log("  BABALA: " + config.error + "\n"); if (!noOpen) openBrowser(url); return; }
    if (!["EADDRINUSE", "EACCES"].includes(err.code)) throw err;
    const other = err.code === "EADDRINUSE" ? await ping(port) : null;
    if (other && other.app === "ai-office" && other.root === sha(ROOT)) { console.log("\n  Bukas na ang office: " + url + "\n"); if (!noOpen) openBrowser(url); return; }
  }
  throw new UserError("Walang libreng port mula " + first + ". Subukan: node office.js --port 5000");
}

/* ---------- commands ---------- */
function flags(args) { const pos = [], f = {}; for (let i = 0; i < args.length; i++) { if (args[i].startsWith("--")) { f[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : ""; } else pos.push(args[i]); } return { pos, f }; }
function needBot(id) { const b = bots().find(b => b.id === String(id || "").toLowerCase()); if (!b) throw new UserError("Walang bot na \"" + (id || "") + "\". Meron: " + bots().map(b => b.id).join(", ")); return b.id; }
function saveConfig(fn) {
  let c = {}; if (fs.existsSync(CONFIG)) { try { c = JSON.parse(readText(CONFIG)); } catch (e) { throw new UserError("Sira ang office.config.json, ayusin muna: " + e.message); } }
  fn(c); writeFile(CONFIG, JSON.stringify(c, null, 2) + "\n");
}
const CMD = {
  start,
  status({ pos: [bot, state, ...task] }) { bot = needBot(bot); if (!STATES.includes(state)) throw new UserError("State: " + STATES.join(" | ")); setTeam(bot, state, task.join(" ")); console.log("ok: " + bot + " " + state); },
  say({ pos: [bot, ...text], f }) {
    if (!text.join(" ").trim()) throw new UserError('Gamit: node office.js say <bot> "mensahe" [--to <bot|boss>] [--item work/...md]');
    say(needBot(bot), text.join(" "), f.to ? (f.to === "boss" ? "boss" : needBot(f.to)) : "", f.item ? resolveId(f.item) : ""); console.log("ok");
  },
  list({ pos: [want] }) {
    if (want && !STATUSES.includes(want)) throw new UserError("Status: " + STATUSES.join(" | "));
    const rows = items().filter(i => !want || i.status === want); if (!rows.length) return console.log("Wala" + (want ? " na " + want : "") + ".");
    rows.forEach(i => console.log(`[${i.status}] ${i.bot} | ${i.title} | ${i.file}${i.unverified ? " | (nabago ang text o hindi pa talaga na-approve ng boss)" : ""}${i.status === "revise" ? " | NOTE: " + i.note.replace(/\n/g, " / ") : ""}`));
  },
  approve({ pos: [file] }) { const id = resolveId(file), it = review(id, "approved"); say("boss", "Approved: " + it.title, "", id); console.log("approved: " + it.file); },
  check({ pos: [file] }) { const it = item(resolveId(file)); console.log((it.status === "approved" ? "OK approved: " : "HINDI approved (" + it.status + "): ") + it.file); if (it.status !== "approved") process.exitCode = 1; },
  "add-agent"({ pos: [id], f }) {
    id = String(id || "").toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(id)) throw new UserError("Pangalan ng agent: maliliit na letra, numero at gitling lang (hal. luna o seo-writer).");
    if (["boss", "manager", "general-purpose", "explore", "plan"].includes(id)) throw new UserError("Reserved ang pangalan na \"" + id + "\". Pumili ng iba.");
    const file = path.join(AGENTS, id + ".md"); if (fs.existsSync(file) || agentFiles().some(a => a.id === id)) throw new UserError("May agent nang \"" + id + "\".");
    if (!f.role) throw new UserError('Kailangan ng --role, hal. --role "SEO writer"');
    if (f.dept && !DEPTS.includes(f.dept)) throw new UserError("--dept: " + DEPTS.join(" | "));
    if (f.skin && !SKINS.includes(f.skin)) throw new UserError("--skin: " + SKINS.join(" | "));
    if (f.color && !hex(f.color)) throw new UserError('--color: hex, hal. "#0369A1"');
    const name = f.name || titleCase(id), desc = f.description || `${name}, ang ${f.role}. Gamitin kapag tinawag ng boss si "${name}" o kapag kailangan ng ${f.role}.`;
    const look = { name, role: f.role }; ["dept", "skin", "color", "emoji"].forEach(k => { if (f[k]) look[k] = f[k]; });
    saveConfig(c => { c.bots = { ...c.bots, [id]: look }; });
    writeFile(file, readText(path.join(ROOT, "playbook", "AGENT-TEMPLATE.md")).replace(/^<!--[\s\S]*?-->\s*/, "").split("{{id}}").join(id).split("{{name}}").join(name).split("{{role}}").join(f.role).split("{{description}}").join(JSON.stringify(desc)));
    console.log("ok: ginawa ang .claude/agents/" + id + ".md. May desk na siya sa office. Punan ang trabaho at rules niya sa file na iyon.");
  },
  "remove-agent"({ pos: [id] }) { // moved, not deleted
    id = String(id || "").toLowerCase(); if (id === "ria") throw new UserError("Si Ria ang manager, kailangan siya ng office.");
    const a = agentFiles().find(a => a.id === id); if (!a) throw new UserError("Walang agent na \"" + id + "\".");
    const dest = path.join(ROOT, ".claude", "agents-off"); fs.mkdirSync(dest, { recursive: true }); fs.renameSync(path.join(AGENTS, a.file), path.join(dest, a.file));
    console.log("ok: naka-off na si " + id + ". Para ibalik, ilipat ang file mula .claude/agents-off papuntang .claude/agents.");
  },
  "set"({ pos: [key, ...v] }) { if (!["name", "owner"].includes(key) || !v.join(" ").trim()) throw new UserError('Gamit: node office.js set name "Pangalan ng Office"   o   set owner "Pangalan mo"'); saveConfig(c => { c[key] = v.join(" ").trim().slice(0, 40); }); console.log("ok"); },
  brand({ pos: [slug, ...n] }) {
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug || "")) throw new UserError('Gamit: node office.js brand <brand-slug> "Pangalan ng Brand"');
    const f = path.join(ROOT, "playbook", "brands", slug, "brand.md"), label = n.join(" ") || titleCase(slug); saveConfig(c => { c.brands = { ...c.brands, [slug]: label }; });
    if (!fs.existsSync(f)) writeFile(f, readText(path.join(ROOT, "playbook", "BRAND-TEMPLATE.md")).replace("<Brand Name>", label).replace(/^> Copy this file[^\n]*\n/m, "")); console.log("ok: punan ang playbook/brands/" + slug + "/brand.md");
  },
  hook() { // called by Claude Code when a subagent starts/stops (see .claude/settings.json). Must never break the user's session.
    try {
      const e = JSON.parse(fs.readFileSync(0, "utf8")), b = bots().find(b => b.id === e.agent_type); if (!b) return;
      if (e.hook_event_name === "SubagentStart") { setTeam(b.id, "working", "May ginagawa para sa'yo"); say(b.id, "Sinimulan ko na, boss."); }
      if (e.hook_event_name === "SubagentStop") { const msg = String(e.last_assistant_message || "").replace(/[#*`>|]/g, "").split("\n").map(s => s.trim()).find(Boolean) || "Tapos na, boss."; setTeam(b.id, "idle", ""); say(b.id, msg.slice(0, 240), "boss"); }
    } catch (e) {}
  },
  doctor() {
    let bad = 0; const ok = (c, good, fix) => { console.log((c ? "  OK    " : "  AYUSIN ") + (c ? good : fix)); if (!c) bad++; };
    const v = +process.versions.node.split(".")[0]; ok(v >= 18, "Node.js " + process.version, "Luma ang Node.js (" + process.version + "). Kailangan 18 pataas: https://nodejs.org");
    config.error = ""; config(); ok(!config.error, "office config", config.error);
    ok(fs.existsSync(path.join(APP, "index.html")) && ["three.min.js", "OrbitControls.js"].every(f => fs.existsSync(path.join(APP, "vendor", f))), "dashboard files", "Kulang ang app folder. I-download ulit ang repo.");
    agentFiles().forEach(a => ok(/^[a-z][a-z0-9-]{0,30}$/.test(a.id) && a.desc, "agent: " + a.id, ".claude/agents/" + a.file + " ay kulang o mali ang name/description sa itaas ng file."));
    try { writeFile(path.join(DATA, ".test"), "x"); fs.unlinkSync(path.join(DATA, ".test")); ok(true, "nakakapag-save sa folder"); } catch (e) { ok(false, "", "Hindi makapag-save dito. Ilipat ang folder sa Documents."); }
    const b = fs.readdirSync(path.join(ROOT, "playbook", "brands")).filter(d => d !== "sample-brand"); console.log(b.length ? "  OK    brands: " + b.join(", ") : "  PAALALA wala ka pang sariling brand. Sa Claude Code, i-type: /setup-office");
    console.log(bad ? "\n  May " + bad + " na dapat ayusin.\n" : "\n  Ayos lahat.\n"); if (bad) process.exitCode = 1;
  },
  help() { console.log(`
  node office.js                      buksan ang office (--port 5000, --no-open)
  node office.js doctor               i-check kung kumpleto ang setup
  node office.js list [status]        mga output (for-review, approved, revise...)
  node office.js approve <file>       i-approve ang output (boss lang)
  node office.js check <file>         approved ba talaga ang file na ito?
  node office.js status <bot> working|waiting|idle "task"
  node office.js say <bot> "mensahe" [--to <bot|boss>] [--item <file>]
  node office.js add-agent <id> --role "..." [--name] [--dept] [--skin] [--color] [--emoji]
  node office.js remove-agent <id>    i-off ang agent (puwedeng ibalik)
  node office.js brand <slug> "Name"  gumawa ng bagong brand file
  node office.js set name|owner "..." palitan ang pangalan ng office o ng boss
`); },
};
async function main() {
  let [name, ...rest] = process.argv.slice(2); if (!name || (name.startsWith("--") && name !== "--help")) { rest = name ? [name, ...rest] : []; name = "start"; }
  if (["--help", "-h"].includes(name)) name = "help";
  if (!Object.prototype.hasOwnProperty.call(CMD, name)) { CMD.help(); process.exitCode = 1; return; }
  await (name === "start" ? start(rest) : CMD[name](flags(rest)));
}
main().catch(e => { console.error(e instanceof UserError ? "Error: " + e.message : e); process.exitCode = 1; });
