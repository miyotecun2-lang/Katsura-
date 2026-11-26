// Katsura · servidor (Node 18+, sin dependencias)
// Guarda los videos en disco y los comparte con todos los navegadores.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = process.env.PORT || 3000;
const KEY = process.env.KATSURA_KEY || ""; // si se define, subir/editar/borrar exige esta contraseña
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const VID = path.join(DATA, "videos"), COV = path.join(DATA, "covers"), DBF = path.join(DATA, "db.json");
fs.mkdirSync(VID, { recursive: true }); fs.mkdirSync(COV, { recursive: true });
let db = { videos: {} };
try { db = JSON.parse(fs.readFileSync(DBF, "utf8")); } catch (e) {}
const persist = () => { fs.writeFileSync(DBF + ".tmp", JSON.stringify(db)); fs.renameSync(DBF + ".tmp", DBF); };
const pub = v => ({ id: v.id, title: v.title, desc: v.desc, added: v.added, vert: v.vert, size: v.size, mime: v.mime, hasCover: !!v.cmime, cv: v.cv || 0, comments: v.comments || [] });
const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(obj === undefined ? "" : JSON.stringify(obj)); };
const body = (req, max = 2e6) => new Promise((ok, no) => { let n = 0; const a = []; req.on("data", c => { n += c.length; if (n > max) { no(new Error("big")); req.destroy(); } else a.push(c); }); req.on("end", () => ok(Buffer.concat(a))); req.on("error", no); });
const json = async req => { try { return JSON.parse((await body(req)).toString() || "{}"); } catch (e) { return {}; } };
const authed = req => !KEY || req.headers["x-key"] === KEY;
const str = (s, n) => String(s == null ? "" : s).slice(0, n);

function serveFile(req, res, file, mime) {
  fs.stat(file, (e, st) => {
    if (e || !st.size) return send(res, 404, {});
    const h = { "content-type": mime, "accept-ranges": "bytes", "cache-control": "public, max-age=3600" };
    let s = 0, en = st.size - 1, code = 200;
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    if (m) {
      if (m[1] === "") s = Math.max(0, st.size - +m[2]); else { s = +m[1]; if (m[2] !== "") en = Math.min(+m[2], en); }
      if (s > en || s >= st.size) { res.writeHead(416, { "content-range": "bytes */" + st.size }); return res.end(); }
      code = 206; h["content-range"] = `bytes ${s}-${en}/${st.size}`;
    }
    h["content-length"] = en - s + 1; res.writeHead(code, h);
    if (req.method === "HEAD") return res.end();
    const rs = fs.createReadStream(file, { start: s, end: en });
    rs.on("error", () => res.destroy()); res.on("close", () => rs.destroy()); rs.pipe(res);
  });
}

const srv = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://x"), p = u.pathname; let m;
    const GET = req.method === "GET" || req.method === "HEAD";
    if (GET && (p === "/" || p === "/index.html")) { res.writeHead(200, { "content-type": "text/html;charset=utf-8" }); return fs.createReadStream(path.join(__dirname, "katsura.html")).pipe(res); }
    if (GET && p === "/api/videos") return send(res, 200, Object.values(db.videos).filter(v => v.ready).map(pub));
    if (GET && (m = p.match(/^\/media\/(\w+)\/(video|cover)$/))) {
      const v = db.videos[m[1]]; if (!v) return send(res, 404, {});
      if (m[2] === "video") return serveFile(req, res, path.join(VID, v.id), v.mime);
      return v.cmime ? serveFile(req, res, path.join(COV, v.id), v.cmime) : send(res, 404, {});
    }
    // ---- A partir de aquí: escritura ----
    if (req.method === "POST" && p === "/api/videos") {
      if (!authed(req)) return send(res, 401, {});
      const b = await json(req), id = crypto.randomBytes(6).toString("hex");
      const v = { id, title: str(b.title, 80) || "Sin título", desc: "", added: Date.now(), vert: !!b.vert, size: +b.size || 0, mime: /^video\//.test(b.mime) ? b.mime : "video/mp4", comments: [], ready: false };
      fs.writeFileSync(path.join(VID, id), ""); db.videos[id] = v; persist(); return send(res, 200, pub(v));
    }
    if ((m = p.match(/^\/api\/videos\/(\w+)(?:\/(chunk|cover|finish))?$/))) {
      const v = db.videos[m[1]], act = m[2]; if (!v) return send(res, 404, {});
      if (req.method === "PATCH" && !act) {
        const b = await json(req);
        if (Object.keys(b).some(k => k !== "comments") && !authed(req)) return send(res, 401, {});
        if (typeof b.title === "string" && b.title.trim()) v.title = str(b.title.trim(), 80);
        if (typeof b.desc === "string") v.desc = str(b.desc, 300);
        if (Array.isArray(b.comments)) v.comments = b.comments.slice(0, 500).map(c => ({ id: str(c.id, 30), text: str(c.text, 300), t: +c.t || 0, at: +c.at || Date.now(), likes: +c.likes || 0, liked: !!c.liked, u: str(c.u, 20), by: str(c.by, 30) }));
        persist(); return send(res, 200, pub(v));
      }
      if (req.method === "DELETE" && !act) {
        if (!authed(req)) return send(res, 401, {});
        fs.rm(path.join(VID, v.id), { force: true }, () => {}); fs.rm(path.join(COV, v.id), { force: true }, () => {});
        delete db.videos[v.id]; persist(); res.writeHead(204); return res.end();
      }
      if (req.method === "PUT" && act === "chunk") {
        if (!authed(req)) return send(res, 401, {});
        const f = path.join(VID, v.id), off = +u.searchParams.get("offset") || 0;
        if (v.ready || off > fs.statSync(f).size) return send(res, 409, {});
        let n = 0; const ws = fs.createWriteStream(f, { flags: "r+", start: off });
        req.on("data", c => { n += c.length; if (n > 64 * 1024 * 1024) { req.destroy(); ws.destroy(); } });
        ws.on("finish", () => send(res, 200, { size: off + n })); ws.on("error", () => send(res, 500, {}));
        return req.pipe(ws);
      }
      if (req.method === "PUT" && act === "cover") {
        if (!authed(req)) return send(res, 401, {});
        const buf = await body(req, 6e6), ct = str(req.headers["content-type"], 40);
        fs.writeFileSync(path.join(COV, v.id), buf); v.cmime = /^image\//.test(ct) ? ct : "image/jpeg"; v.cv = Date.now(); persist();
        return send(res, 200, { cv: v.cv });
      }
      if (req.method === "POST" && act === "finish") {
        if (!authed(req)) return send(res, 401, {});
        const size = fs.statSync(path.join(VID, v.id)).size;
        if (!size || (v.size && size !== v.size)) return send(res, 409, { size });
        v.size = size; v.ready = true; persist(); return send(res, 200, pub(v));
      }
    }
    send(res, 404, {});
  } catch (e) { try { send(res, 500, {}); } catch (_) {} }
});
srv.requestTimeout = 0; srv.headersTimeout = 60000;
srv.listen(PORT, "0.0.0.0", () => console.log("Katsura listo en http://localhost:" + PORT + (KEY ? " (con contraseña)" : " (sin contraseña: define KATSURA_KEY)")));
