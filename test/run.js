/* Hard test: copies the office to a temp folder (with spaces and ñ in the path) and uses it like a new user. Run: node test/run.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http"), { spawn, spawnSync } = require("child_process");
const SRC = path.join(__dirname, ".."), base = fs.mkdtempSync(path.join(os.tmpdir(), "ai office ñ ")), R = path.join(base, "AI Office");
fs.cpSync(SRC, R, { recursive: true, filter: s => ![".git", "data", "office.config.json", "test"].includes(path.relative(SRC, s).split(path.sep)[0]) });
["work", "inbox"].forEach(d => fs.readdirSync(path.join(R, d)).forEach(x => fs.readdirSync(path.join(R, d, x)).forEach(f => f !== ".gitkeep" && fs.rmSync(path.join(R, d, x, f), { recursive: true }))));
let pass = 0, fail = 0;
const t = (name, ok, info) => { ok ? pass++ : fail++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  -> " + JSON.stringify(info))); };
const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(R, "office.js"), ...a], { cwd: os.tmpdir(), encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
const hook = o => spawnSync(process.execPath, [path.join(R, "office.js"), "hook"], { input: typeof o === "string" ? o : JSON.stringify(o), encoding: "utf8" });
const PORT = 20000 + process.pid % 20000;
const req = (p, o = {}) => new Promise((res, rej) => { const q = http.request({ host: "127.0.0.1", port: o.port || PORT, path: p, method: o.method || "GET", headers: { Host: "localhost:" + PORT, ...o.headers } }, r => { const b = []; r.on("data", c => b.push(c)); r.on("error", rej); r.on("end", () => { const s = Buffer.concat(b).toString(); let j; try { j = JSON.parse(s); } catch (e) {} res({ code: r.statusCode, s, j, h: r.headers }); }); }); q.on("error", rej); q.end(o.body); });
const post = (b, h) => req("/api/review", { method: "POST", headers: { "X-Office": "1", "Content-Type": "application/json", ...h }, body: typeof b === "string" ? b : JSON.stringify(b) });
const W = (id, s) => fs.writeFileSync(path.join(R, "work", id), s), RD = id => fs.readFileSync(path.join(R, "work", id), "utf8");
const state = async () => (await req("/api/state")).j, get = async id => (await state()).items.find(i => i.id === id);
const boot = port => new Promise(r => { const p = spawn(process.execPath, [path.join(R, "office.js"), "--no-open", "--port", String(port)]); p.stdout.on("data", d => { if (/http:/.test(d)) r({ p, out: String(d) }); }); p.stderr.on("data", d => console.log("server:", String(d))); setTimeout(() => r({ p, out: "" }), 8000).unref(); });

(async () => {
  t("doctor on a fresh copy", cli("doctor").code === 0, cli("doctor").out);
  const { p: srv, out } = await boot(PORT); t("server starts", out.includes(String(PORT)), out);
  try {
    let r = await req("/"); t("page loads", r.code === 200 && r.s.includes("Command Center"));
    const refs = [...r.s.matchAll(/src="([^"$]+)"/g)].map(m => m[1]); for (const f of refs) t("page file " + f, (await req("/" + f)).code === 200);
    const cfg = JSON.parse((await req("/api/config.js")).s.replace(/^window\.OFFICE = /, "").replace(/;$/, "")); t("8 basic bots", cfg.bots.length === 8, cfg.bots.map(b => b.id));
    for (const b of ["ria", "zhenj", "dell", "bojo", "kath", "mina", "chibu", "kevin", "bboy", "meka", "hazel", "timo"]) t("images " + b, (await req(`/avatars/${b}.jpg`)).code + (await req(`/avatars/sprites/${b}.webp`)).code === 400);
    let s = await state(); t("starts empty", !s.items.length && !s.activity.length && !Object.keys(s.team).length, s);
    t("unchanged state is small", (await req("/api/state?since=" + s.stamp)).j.same === true);

    const A = "03-copy/a.md"; W(A, "---\nbot: bojo\nbrand: sample-brand\ntitle: \"Tatlong \\\"caption\\\"\"\nstatus: for-review\ncreated: 2026-01-02\n---\n# Heading\n\nUnang caption ₱220 ☕\n");
    let it = await get(A); t("output shows up", it && it.status === "for-review" && it.title === 'Tatlong "caption"' && it.body.includes("₱220 ☕"), it);
    t("bot waits for approval by itself", (await state()).team.bojo.state === "waiting");
    t("revise needs a note", (await post({ id: A, status: "revise" })).code === 400);
    t("revise saves", (await post({ id: A, status: "revise", note: 'Mas "kwela"\nline 2: ok --- # x', hash: it.hash })).code === 200);
    it = await get(A); t("note survives quotes and newlines", it.status === "revise" && it.note === 'Mas "kwela"\nline 2: ok --- # x' && it.title === 'Tatlong "caption"', it);
    t("list shows the note to the bot", cli("list", "revise").out.includes("kwela"));
    t("check refuses revise", cli("check", "work/" + A).code === 1);
    W(A, RD(A).replace(/status: revise/, "status: for-review") + "\nBago\n");
    t("stale page cannot approve new text", (await post({ id: A, status: "approved", hash: it.hash })).j.error === "changed");
    it = await get(A); t("approve", (await post({ id: A, status: "approved", hash: it.hash })).code === 200 && (await get(A)).status === "approved" && !(await get(A)).note);
    t("check accepts approved", cli("check", path.join(R, "work", A)).code === 0, cli("check", "work/" + A).out);
    W(A, RD(A).replace("Unang", "Ibang")); t("edit after approval goes back to review", (await get(A)).status === "for-review" && cli("check", "work/" + A).code === 1);
    t("approve by command", cli("approve", "work/" + A).code === 0 && (await get(A)).status === "approved");
    W("03-copy/fake.md", "---\nbot: bojo\nstatus: approved\n---\nself approved"); t("a bot cannot approve itself in the file", (await get("03-copy/fake.md")).status === "for-review" && cli("check", "work/03-copy/fake.md").code === 1);
    t("reject", (await post({ id: "03-copy/fake.md", status: "rejected" })).code === 200 && (await get("03-copy/fake.md")).status === "rejected");

    W("02-briefs/crlf.md", "\uFEFF---\r\nbot: dell\r\nsummary: >\r\n  mahabang\r\n  buod\r\nstatus: for-review\r\n---\r\nLaman\r\n"); it = await get("02-briefs/crlf.md"); t("Windows line endings + BOM", it.summary === "mahabang buod" && it.body.trim() === "Laman", it);
    t("approve Windows file", (await post({ id: "02-briefs/crlf.md", status: "approved", hash: it.hash })).code === 200 && (await get("02-briefs/crlf.md")).status === "approved");
    W("01-plans/walang header.md", "# Plan ng linggo\n\nText lang."); it = await get("01-plans/walang header.md"); t("file with no header still works", it.bot === "zhenj" && it.title === "Plan ng linggo" && it.status === "for-review", it);
    t("approve it too", (await post({ id: it.id, status: "approved" })).code === 200 && (await get(it.id)).status === "approved");
    W("03-copy/bad.md", "---\nstatus: ewan\ncreated: kahapon\n---\n"); it = await get("03-copy/bad.md"); t("bad status/date does not break", it.status === "for-review" && !isNaN(new Date(it.created)), it);
    W("03-copy/broken.md", "---\nbot: bojo\nwalang dulo"); W("03-copy/empty.md", ""); t("broken + empty files do not break", (await req("/api/state")).code === 200);
    W("03-copy/xss.md", "---\ntitle: <img src=x onerror=alert(1)>\n---\n<script>1</script>"); t("html is sent as data only", (await get("03-copy/xss.md")).title.startsWith("<img"));

    for (const p of ["/../office.js", "/..%2foffice.js", "/%2e%2e/office.js", "/..%5coffice.js", "/%2e%2e%5cCLAUDE.md", "/avatars/../../office.default.json", "/%00", "/nope"]) t("blocked path " + p, (await req(p)).code === 404, (await req(p)).code);
    t("bad url", (await req("/%zz")).code === 400);
    for (const id of ["../CLAUDE.md", "../../x.md", "03-copy/../../CLAUDE.md", "..\\CLAUDE.md", "C:\\Windows\\x.md", "", null]) t("blocked review of " + id, (await post({ id, status: "approved" })).code === 400);
    t("other website cannot approve", (await post({ id: A, status: "approved" }, { Origin: "https://evil.example" })).code === 403);
    t("no header, no approve", (await post({ id: A, status: "approved" }, { "X-Office": "0" })).code === 403);
    t("DNS rebinding blocked", (await req("/api/state", { headers: { Host: "evil.example" } })).code === 403);
    t("bad json", (await post("{")).code === 400); t("status is limited", (await post({ id: A, status: "posted" })).code === 400);
    t("huge post refused", (await post("x".repeat(200000))).code === 413); t("server still alive", (await req("/api/ping")).code === 200);

    hook({ hook_event_name: "SubagentStart", agent_type: "kath" }); s = await state(); t("hook: working", s.team.kath.state === "working" && s.activity.at(-1).bot === "kath", s.team);
    hook({ hook_event_name: "SubagentStop", agent_type: "kath", last_assistant_message: "## Tapos na ang **edit**\nx" }); s = await state(); t("hook: done", s.team.kath.state === "idle" && s.activity.at(-1).text === "Tapos na ang edit" && s.activity.at(-1).to === "boss", s.activity.at(-1));
    const n = s.activity.length; t("hook ignores others and junk", hook({ hook_event_name: "SubagentStart", agent_type: "Explore" }).status === 0 && hook("junk").status === 0 && hook("").status === 0 && (await state()).activity.length === n);
    t("status + say", cli("status", "mina", "working", "Inaayos ang post").code === 0 && cli("say", "mina", "Hi", "--to", "bojo").code === 0 && (await state()).activity.at(-1).to === "bojo");
    t("clear errors", [cli("status", "wala", "idle"), cli("status", "mina", "x"), cli("say", "mina"), cli("check", "x"), cli("list", "x"), cli("ewan")].every(r => r.code === 1 && !/ at .*office\.js/.test(r.out)));
    await Promise.all(Array.from({ length: 12 }, (_, i) => new Promise(r => spawn(process.execPath, [path.join(R, "office.js"), "say", "bojo", "sabay " + i]).on("exit", r)))); t("12 bots talking at once", (await state()).activity.filter(a => a.text.startsWith("sabay")).length === 12);
    await Promise.all(Array.from({ length: 12 }, (_, i) => new Promise(r => spawn(process.execPath, [path.join(R, "office.js"), "status", "bojo", "working", "t" + i]).on("exit", r)))); t("12 status writes at once", (await state()).team.bojo.state === "working");

    r = cli("add-agent", "luna", "--name", "Luna", "--role", "SEO writer", "--dept", "creative", "--emoji", "🔎"); t("add own agent", r.code === 0, r.out);
    const s2 = await state(); t("page learns about it", s2.configStamp !== cfg.stamp);
    const c2 = JSON.parse((await req("/api/config.js")).s.slice(16, -1)).bots.find(b => b.id === "luna"); t("agent has a desk + spare look", c2 && c2.dept === "creative" && c2.skin === "bboy" && c2.role === "SEO writer", c2);
    const lf = fs.readFileSync(path.join(R, ".claude/agents/luna.md"), "utf8"); t("agent file is valid", lf.startsWith("---\nname: luna\ndescription: ") && !lf.includes("{{"), lf.slice(0, 200)); t("doctor accepts it", cli("doctor").code === 0);
    t("bad agents refused", [["luna", "--role", "x"], ["../x", "--role", "x"], ["a b", "--role", "x"], ["nova"], ["boss", "--role", "x"], ["nova", "--role", "x", "--skin", "zz"]].every(a => cli("add-agent", ...a).code === 1));
    fs.writeFileSync(path.join(R, ".claude/agents/manual.md"), "---\nname: manual\ndescription: Gawa sa kamay\n---\nHi"); t("hand-made agent file works", (await req("/api/config.js")).s.includes('"manual"'));
    fs.writeFileSync(path.join(R, ".claude/agents/sira.md"), "walang header"); t("doctor finds a broken agent", cli("doctor").code === 1 && (await req("/api/config.js")).code === 200); fs.rmSync(path.join(R, ".claude/agents/sira.md"));
    for (let i = 0; i < 14; i++) cli("add-agent", "extra-" + i, "--role", "Helper " + i); t("24 agents", JSON.parse((await req("/api/config.js")).s.slice(16, -1)).bots.length === 24);
    t("remove agent", cli("remove-agent", "luna").code === 0 && !(await req("/api/config.js")).s.includes('"luna"') && fs.existsSync(path.join(R, ".claude/agents-off/luna.md")) && cli("remove-agent", "ria").code === 1);
    t("brand + names", cli("brand", "my-shop", "My Shop").code === 0 && cli("set", "owner", "Ana").code === 0 && cli("set", "name", "</script><b>X").code === 0 && fs.readFileSync(path.join(R, "playbook/brands/my-shop/brand.md"), "utf8").includes("My Shop"));
    r = (await req("/api/config.js")).s; t("names cannot break the page", !r.includes("</script>") && r.includes("Ana"));
    const keep = fs.readFileSync(path.join(R, "office.config.json"), "utf8"); fs.writeFileSync(path.join(R, "office.config.json"), "{ sira"); t("broken config: still opens, never overwritten", (await req("/")).code === 200 && (await req("/api/config.js")).code === 200 && cli("doctor").code === 1 && cli("set", "owner", "X").code === 1 && fs.readFileSync(path.join(R, "office.config.json"), "utf8") === "{ sira"); fs.writeFileSync(path.join(R, "office.config.json"), keep);

    for (let i = 0; i < 1000; i++) W("06-other/n" + i + ".md", "---\nbot: extra-1\ntitle: t" + i + "\n---\n" + "x".repeat(3000));
    await state(); const t0 = Date.now(); await state(); t("1000 outputs: fast refresh", Date.now() - t0 < 800, Date.now() - t0);
    const again = spawnSync(process.execPath, [path.join(R, "office.js"), "--no-open", "--port", String(PORT)], { encoding: "utf8", timeout: 8000 }); t("opening twice reuses the same office", again.status === 0 && again.stdout.includes("Bukas na ang office"), again.stdout);
    const block = http.createServer((q, s) => s.end("x")); await new Promise(r => block.listen(PORT + 1, "127.0.0.1", r)); const o2 = await boot(PORT + 1); t("busy port: moves to the next", o2.out.includes(String(PORT + 2)), o2.out); o2.p.kill(); block.close();
    t("bad port", cli("start", "--port", "abc").code === 1);
  } finally { srv.kill(); }
  console.log(`\n${pass} pasado, ${fail} bagsak`); process.exitCode = fail ? 1 : 0;
  setTimeout(() => { try { fs.rmSync(base, { recursive: true, force: true }); } catch (e) {} }, 300);
})();
