/* DNZ Files V2.3 — motor de arquivos por projeto, validação e prévia 2D/3D. Sem dependências. */
(function (root) {
  "use strict";
  var LIM = { maxFiles: 200, maxFile: 300000, maxTotal: 2000000 };
  var EXT = /\.(html|css|js|mjs|json|md|txt|svg)$/i;

  var ACTION_ALIAS = {
    CREATE: "CREATE_FILE", WRITE: "CREATE_FILE", WRITE_FILE: "CREATE_FILE", ADD_FILE: "CREATE_FILE", NEW_FILE: "CREATE_FILE",
    UPDATE: "EDIT_FILE", UPDATE_FILE: "EDIT_FILE", MODIFY_FILE: "EDIT_FILE", REPLACE_FILE: "EDIT_FILE", EDIT: "EDIT_FILE",
    DELETE: "DELETE_FILE", REMOVE_FILE: "DELETE_FILE", REMOVE: "DELETE_FILE",
    RENAME: "RENAME_FILE", MOVE_FILE: "RENAME_FILE", MOVE: "RENAME_FILE",
    MKDIR: "CREATE_DIRECTORY", CREATE_FOLDER: "CREATE_DIRECTORY", CREATE_DIR: "CREATE_DIRECTORY"
  };

  function normPath(p) {
    if (typeof p !== "string") return null;
    var s = p.trim().replace(/^\.\//, "").replace(/^\/+/, "");
    if (!s || s.indexOf("\\") >= 0 || s.indexOf("\0") >= 0) return null;
    var parts = s.split("/");
    for (var i = 0; i < parts.length; i++) if (!parts[i] || parts[i] === "." || parts[i] === "..") return null;
    return parts.join("/");
  }

  function sanitizeJson(s) {
    var out = "", inStr = false, esc = false, c, i, j;
    for (i = 0; i < s.length; i++) {
      c = s.charAt(i);
      if (inStr) {
        if (esc) { esc = false; out += c; continue; }
        if (c === "\\") { esc = true; out += c; continue; }
        if (c === '"') { inStr = false; out += c; continue; }
        if (c === "\n") { out += "\\n"; continue; }
        if (c === "\r") { out += "\\r"; continue; }
        if (c === "\t") { out += "\\t"; continue; }
        if (c < " ") { out += "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4); continue; }
        out += c;
      } else {
        if (c === '"') { inStr = true; out += c; continue; }
        if (c === ",") {
          j = i + 1;
          while (j < s.length && /\s/.test(s.charAt(j))) j++;
          if (s.charAt(j) === "}" || s.charAt(j) === "]") continue;
        }
        out += c;
      }
    }
    return out;
  }

  function tryParse(raw) {
    var t = String(raw).trim();
    try { return JSON.parse(t); } catch (e1) {}
    try { return JSON.parse(sanitizeJson(t)); } catch (e2) {}
    var a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try { return JSON.parse(sanitizeJson(t.slice(a, b + 1))); } catch (e3) {}
    }
    return null;
  }

  function canonicalOp(op) {
    if (!op || typeof op !== "object") return op;
    var o = {}, k;
    for (k in op) o[k] = op[k];
    var a = typeof o.action === "string" ? o.action.trim().toUpperCase().replace(/[\s-]+/g, "_") : "";
    o.action = ACTION_ALIAS[a] || a;
    if (typeof o.path !== "string") {
      if (typeof o.file === "string") o.path = o.file;
      else if (typeof o.filename === "string") o.path = o.filename;
    }
    return o;
  }

  function extractVisualPlan(text) {
    var src = String(text || "");
    var m = /```[ \t]*json[-_ ]?plan[ \t]*\r?\n?([\s\S]*?)```/i.exec(src);
    if (!m) return null;
    var obj = tryParse(m[1]);
    return obj && typeof obj === "object" ? obj : null;
  }

  function diagnoseOps(text) {
    var src = String(text || "");
    var re = /```[ \t]*json[-_ ]?ops[ \t]*\r?\n?/gi, m, ops = [], summary = "", stage = null, found = false, truncated = false, invalid = false;
    while ((m = re.exec(src))) {
      found = true;
      var start = re.lastIndex, end = src.indexOf("```", start), raw;
      if (end < 0) { raw = src.slice(start); truncated = true; } else { raw = src.slice(start, end); re.lastIndex = end + 3; }
      var o = tryParse(raw);
      if (o && Array.isArray(o.operations)) {
        if (!summary && o.summary) summary = String(o.summary);
        if (!stage && o.stage) stage = o.stage;
        ops = ops.concat(o.operations);
      } else if (!truncated) {
        invalid = true;
      }
      if (truncated) break;
    }
    if (!found) return { plan: null, error: "missing" };
    if (!ops.length) return { plan: null, error: truncated ? "truncated" : (invalid ? "invalid" : "invalid") };
    if (truncated) return { plan: null, error: "truncated" };
    return {
      plan: {
        summary: summary || "Alterações de arquivos",
        stage: stage || null,
        operations: ops.slice(0, 40).map(canonicalOp)
      },
      error: null
    };
  }

  function parseOps(text) { return diagnoseOps(text).plan; }

  function applyOps(files, ops, opts) {
    var approved = !!(opts && opts.approved);
    var out = {}, k;
    for (k in (files || {})) out[k] = files[k];
    var res = { ok: false, files: files || {}, applied: [], needsApproval: [], errors: [] };

    ops.forEach(function (op, i) {
      var tag = "#" + (i + 1) + " ";
      var a = op && typeof op.action === "string" ? op.action.toUpperCase() : "";
      a = ACTION_ALIAS[a] || a;
      var p = normPath(op && (op.path || op.file || op.filename));
      if (!p) { res.errors.push(tag + "caminho inválido"); return; }
      if (a === "CREATE_DIRECTORY") { out[p + "/.keep"] = ""; res.applied.push("Pasta " + p); return; }
      if (!EXT.test(p)) { res.errors.push(tag + "extensão não permitida: " + p); return; }
      if (a === "CREATE_FILE") {
        if (typeof op.content !== "string") { res.errors.push(tag + "sem conteúdo: " + p); return; }
        if (p in out && out[p] !== op.content) res.needsApproval.push("Sobrescrever " + p);
        out[p] = op.content; res.applied.push("Criar " + p);
      } else if (a === "EDIT_FILE") {
        if (!(p in out)) {
          if (typeof op.content === "string") { out[p] = op.content; res.applied.push("Criar " + p); return; }
          res.errors.push(tag + "arquivo não existe: " + p); return;
        }
        if (typeof op.content === "string") {
          res.needsApproval.push("Substituir todo o conteúdo de " + p);
          out[p] = op.content; res.applied.push("Reescrever " + p); return;
        }
        if (!Array.isArray(op.edits) || !op.edits.length) { res.errors.push(tag + "sem edições: " + p); return; }
        var txt = out[p], bad = "";
        op.edits.forEach(function (e) {
          if (bad) return;
          if (!e || typeof e.find !== "string" || !e.find || typeof e.replace !== "string") { bad = "edição malformada"; return; }
          var first = txt.indexOf(e.find);
          if (first < 0) { bad = "trecho não encontrado: \"" + e.find.slice(0, 40).replace(/\s+/g, " ") + "\""; return; }
          if (txt.indexOf(e.find, first + 1) >= 0) { bad = "trecho ambíguo (aparece mais de uma vez): \"" + e.find.slice(0, 40).replace(/\s+/g, " ") + "\""; return; }
          txt = txt.slice(0, first) + e.replace + txt.slice(first + e.find.length);
        });
        if (bad) { res.errors.push(tag + p + ": " + bad); return; }
        out[p] = txt; res.applied.push("Editar " + p);
      } else if (a === "DELETE_FILE") {
        if (!(p in out)) { res.errors.push(tag + "arquivo não existe: " + p); return; }
        delete out[p]; res.needsApproval.push("Apagar " + p); res.applied.push("Apagar " + p);
      } else if (a === "RENAME_FILE") {
        var to = normPath(op.to);
        if (!to || !EXT.test(to)) { res.errors.push(tag + "destino inválido"); return; }
        if (!(p in out)) { res.errors.push(tag + "arquivo não existe: " + p); return; }
        if (to in out) res.needsApproval.push("Substituir " + to + " ao renomear");
        out[to] = out[p]; delete out[p]; res.applied.push("Renomear " + p + " → " + to);
      } else { res.errors.push(tag + "ação desconhecida: " + a); }
    });

    var names = Object.keys(out), total = 0;
    names.forEach(function (n) {
      total += out[n].length;
      if (out[n].length > LIM.maxFile) res.errors.push("arquivo grande demais: " + n);
    });
    if (names.length > LIM.maxFiles) res.errors.push("arquivos demais");
    if (total > LIM.maxTotal) res.errors.push("projeto grande demais");

    if (res.errors.length) { res.applied = []; return res; }
    if (res.needsApproval.length && !approved) { res.applied = []; return res; }
    res.ok = true; res.files = out; return res;
  }

  // Auditoria estática rápida de qualidade antes/depois da prévia (sem travar execução)
  function inspectProjectQuality(files) {
    var warnings = [];
    if (!files || typeof files["index.html"] !== "string") return { ok: false, warnings: ["index.html ausente"] };
    var js = "";
    Object.keys(files).forEach(function (k) {
      if (/\.(js|mjs|html)$/i.test(k)) js += "\n" + files[k];
    });
    var is3D = /THREE\.|three(\.min)?\.js/.test(js);
    if (is3D) {
      if (/CapsuleGeometry/.test(js)) warnings.push("Uso de CapsuleGeometry (incompatível com Three.js r128).");
      if (!/requestAnimationFrame/.test(js)) warnings.push("Loop de animação requestAnimationFrame não detectado.");
      if (!/Light/.test(js)) warnings.push("Iluminação 3D explícita não detectada.");
    } else {
      if (!/getContext\s*\(\s*['"]2d['"]\s*\)/.test(js) && !/THREE\./.test(js)) {
        warnings.push("Contexto de renderização 2D/3D não identificado.");
      }
    }
    return { ok: warnings.length === 0, is3D: is3D, warnings: warnings };
  }

  var HEAD_STYLE = "<style>canvas{touch-action:none}html{-webkit-tap-highlight-color:transparent;overscroll-behavior:none}body{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}</style>";
  var HEAD_SCRIPT = "<script>(function(){function s(m){try{parent.postMessage({dnz:'error',msg:String(m).slice(0,300)},'*')}catch(e){}}" +
    "window.addEventListener('error',function(e){s((e.message||'erro')+(e.lineno?' (linha '+e.lineno+')':''))});" +
    "window.addEventListener('error',function(e){var t=e.target;if(t&&t!==window&&(t.tagName==='SCRIPT'||t.tagName==='LINK')){var u=t.src||t.href||'';if(u.indexOf('blob:')===0)u='módulo local';s('Falha ao carregar '+(t.tagName==='SCRIPT'?'script':'estilo')+': '+u+' (verifique a internet)')}},true);" +
    "window.addEventListener('unhandledrejection',function(e){s('Promise: '+(e.reason&&e.reason.message||e.reason))});" +
    "var ce=console.error;console.error=function(){try{s('console.error: '+[].slice.call(arguments).join(' '))}catch(e){}return ce.apply(console,arguments)};" +
    "window.addEventListener('keydown',function(e){var t=e.target&&e.target.tagName;if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT')return;" +
    "if((e.keyCode>=37&&e.keyCode<=40)||e.keyCode===32)e.preventDefault()},{passive:false});" +
    "window.addEventListener('keydown',function(e){if(e.key==='Escape')try{parent.postMessage({dnz:'escape'},'*')}catch(x){}});" +
    "window.addEventListener('load',function(){try{window.focus()}catch(e){}});})();<\/script>";

  var IMPORT_RE = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"'\n]+)\2/g;

  function resolveLocal(fromPath, spec) {
    var base = fromPath.split("/").slice(0, -1);
    var parts = base.concat(spec.split(/[?#]/)[0].split("/")), out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] === "." || parts[i] === "") continue;
      if (parts[i] === "..") { if (!out.length) return null; out.pop(); } else out.push(parts[i]);
    }
    var r = out.join("/");
    if (!/\.[a-z0-9]+$/i.test(r)) r += ".js";
    return normPath(r);
  }

  function collectModules(files, entry) {
    var order = [], sources = {}, state = {}, hasLocal = false;
    function visit(p) {
      if (state[p]) return;
      state[p] = 1;
      var code = files[p];
      var rewritten = code.replace(IMPORT_RE, function (m, pre, q, spec) {
        var t = resolveLocal(p, spec);
        if (!t || typeof files[t] !== "string") return m;
        hasLocal = true;
        if (state[t] !== 1) visit(t);
        else return m;
        return pre + q + "__DNZ__/" + t + q;
      });
      sources[p] = rewritten; order.push(p); state[p] = 2;
    }
    visit(entry);
    return hasLocal ? { order: order, sources: sources } : null;
  }

  function moduleBootstrap(mods, entry) {
    var data = JSON.stringify({ o: mods.order, s: mods.sources, e: entry }).replace(/</g, "\\u003c");
    return "<script>(function(){var D=" + data + ",U={};try{D.o.forEach(function(p){" +
      "var c=D.s[p].replace(/__DNZ__\\/([^\"'\\n]+)/g,function(m,q){return U[q]||m});" +
      "U[p]=URL.createObjectURL(new Blob([c],{type:'text/javascript'}))});" +
      "var t=document.createElement('script');t.type='module';t.src=U[D.e];document.body.appendChild(t)}" +
      "catch(e){try{parent.postMessage({dnz:'error',msg:'Módulos: '+e.message},'*')}catch(x){}}})();<\/script>";
  }

  function buildPreviewHtml(files) {
    if (!files || typeof files["index.html"] !== "string") return null;
    var html = files["index.html"];

    html = html.replace(/<link\b[^>]*>/gi, function (tag) {
      if (!/rel=["']?stylesheet/i.test(tag)) return tag;
      var m = /href=["']?([^"'\s>]+)/i.exec(tag), p = m && normPath(m[1].split(/[?#]/)[0]);
      return p && typeof files[p] === "string" ? "<style>\n" + files[p].replace(/<\/style/gi, "<\\/style") + "\n</style>" : tag;
    });

    var bodyAt = html.search(/<body\b/i), deferred = [];
    html = html.replace(/<script\b([^>]*)>\s*<\/script>/gi, function (tag, attrs, offset) {
      var m = /src\s*=\s*["']?([^"'\s>]+)/i.exec(attrs), p = m && normPath(m[1].split(/[?#]/)[0]);
      if (!(p && typeof files[p] === "string")) return tag;
      var code = files[p].replace(/<\/script/gi, "<\\/script");
      if (/type\s*=\s*["']?module/i.test(attrs)) {
        var mods = collectModules(files, p);
        if (mods) return moduleBootstrap(mods, p);
        return "<script type=\"module\">\n" + code + "\n<\/script>";
      }
      var inHead = bodyAt >= 0 && offset < bodyAt;
      if (/\bdefer\b/i.test(attrs) || inHead) { deferred.push("<script>\n" + code + "\n<\/script>"); return ""; }
      return "<script>\n" + code + "\n<\/script>";
    });
    if (deferred.length) {
      var endBody = html.toLowerCase().lastIndexOf("</body>");
      var joined = deferred.join("\n");
      html = endBody >= 0 ? html.slice(0, endBody) + joined + "\n" + html.slice(endBody) : html + "\n" + joined;
    }

    var inj = (/name=["']?viewport/i.test(html) ? "" : "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">") + HEAD_STYLE + HEAD_SCRIPT;
    var mh = /<head\b[^>]*>/i.exec(html), mHtml;
    if (mh) {
      html = html.slice(0, mh.index + mh[0].length) + inj + html.slice(mh.index + mh[0].length);
    } else if ((mHtml = /<html\b[^>]*>/i.exec(html))) {
      html = html.slice(0, mHtml.index + mHtml[0].length) + "<head>" + inj + "</head>" + html.slice(mHtml.index + mHtml[0].length);
    } else {
      var md = /^\s*<!doctype[^>]*>/i.exec(html);
      html = md ? md[0] + "<head>" + inj + "</head>" + html.slice(md[0].length) : "<head>" + inj + "</head>" + html;
    }
    if (!/^\s*<!doctype/i.test(html)) html = "<!doctype html>" + html;
    return html;
  }

  var api = {
    normPath: normPath,
    parseOps: parseOps,
    diagnoseOps: diagnoseOps,
    extractVisualPlan: extractVisualPlan,
    applyOps: applyOps,
    inspectProjectQuality: inspectProjectQuality,
    buildPreviewHtml: buildPreviewHtml,
    sanitizeJson: sanitizeJson,
    LIMITS: LIM
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DNZFS = api;
})(typeof window !== "undefined" ? window : globalThis);
