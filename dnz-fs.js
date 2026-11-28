/* DNZ Files — motor de arquivos por projeto (Fase 1). Sem dependências. */
(function (root) {
  "use strict";
  var LIM = { maxFiles: 200, maxFile: 300000, maxTotal: 2000000 };
  var EXT = /\.(html|css|js|json|md|txt|svg)$/i;

  function normPath(p) {
    if (typeof p !== "string") return null;
    var s = p.trim().replace(/^\.\//, "");
    if (!s || s[0] === "/" || s.indexOf("\\") >= 0 || s.indexOf("\0") >= 0) return null;
    var parts = s.split("/");
    for (var i = 0; i < parts.length; i++) if (!parts[i] || parts[i] === "." || parts[i] === "..") return null;
    return parts.join("/");
  }

  function parseOps(text) {
    var m = /```json-ops\s*([\s\S]*?)```/i.exec(String(text || ""));
    if (!m) return null;
    try {
      var o = JSON.parse(m[1]);
      if (!o || !Array.isArray(o.operations) || !o.operations.length) return null;
      return { summary: String(o.summary || "Alterações de arquivos"), operations: o.operations.slice(0, 40) };
    } catch (e) { return null; }
  }

  // Atômico: se houver erro ou ação destrutiva sem aprovação, nada é aplicado.
  function applyOps(files, ops, opts) {
    var approved = !!(opts && opts.approved);
    var out = {}, k;
    for (k in (files || {})) out[k] = files[k];
    var res = { ok: false, files: files || {}, applied: [], needsApproval: [], errors: [] };

    ops.forEach(function (op, i) {
      var tag = "#" + (i + 1) + " ";
      var a = op && typeof op.action === "string" ? op.action.toUpperCase() : "";
      var p = normPath(op && op.path);
      if (!p) { res.errors.push(tag + "caminho inválido"); return; }
      if (a === "CREATE_DIRECTORY") { out[p + "/.keep"] = ""; res.applied.push("Pasta " + p); return; }
      if (!EXT.test(p)) { res.errors.push(tag + "extensão não permitida: " + p); return; }
      if (a === "CREATE_FILE") {
        if (typeof op.content !== "string") { res.errors.push(tag + "sem conteúdo: " + p); return; }
        if (p in out) res.needsApproval.push("Sobrescrever " + p);
        out[p] = op.content; res.applied.push("Criar " + p);
      } else if (a === "EDIT_FILE") {
        if (!(p in out)) { res.errors.push(tag + "arquivo não existe: " + p); return; }
        if (typeof op.content === "string") {
          res.needsApproval.push("Substituir todo o conteúdo de " + p);
          out[p] = op.content; res.applied.push("Reescrever " + p); return;
        }
        if (!Array.isArray(op.edits) || !op.edits.length) { res.errors.push(tag + "sem edições: " + p); return; }
        var txt = out[p], bad = false;
        op.edits.forEach(function (e) {
          if (!e || typeof e.find !== "string" || !e.find || typeof e.replace !== "string") { bad = true; return; }
          var first = txt.indexOf(e.find);
          if (first < 0 || txt.indexOf(e.find, first + 1) >= 0) { bad = true; return; }
          txt = txt.slice(0, first) + e.replace + txt.slice(first + e.find.length);
        });
        if (bad) { res.errors.push(tag + "trecho não encontrado (ou ambíguo) em " + p); return; }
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

  var ERR_CATCHER = "<script>(function(){function s(m){try{parent.postMessage({dnz:'error',msg:String(m).slice(0,300)},'*')}catch(e){}}" +
    "window.addEventListener('error',function(e){s((e.message||'erro')+(e.lineno?' (linha '+e.lineno+')':''))});" +
    "window.addEventListener('unhandledrejection',function(e){s('Promise: '+(e.reason&&e.reason.message||e.reason))});})();<\/script>";

  // Monta um HTML único a partir de index.html + css/js locais. null se não houver index.html.
  function buildPreviewHtml(files) {
    if (!files || typeof files["index.html"] !== "string") return null;
    var html = files["index.html"];
    html = html.replace(/<link\b[^>]*>/gi, function (tag) {
      if (!/rel=["']?stylesheet/i.test(tag)) return tag;
      var m = /href=["']?([^"'\s>]+)/i.exec(tag), p = m && normPath(m[1]);
      return p && typeof files[p] === "string" ? "<style>\n" + files[p].replace(/<\/style/gi, "<\\/style") + "\n</style>" : tag;
    });
    html = html.replace(/<script\b([^>]*)><\/script>/gi, function (tag, attrs) {
      var m = /src=["']?([^"'\s>]+)/i.exec(attrs), p = m && normPath(m[1]);
      return p && typeof files[p] === "string" ? "<script>\n" + files[p].replace(/<\/script/gi, "<\\/script") + "\n<\/script>" : tag;
    });
    return ERR_CATCHER + html;
  }

  var api = { normPath: normPath, parseOps: parseOps, applyOps: applyOps, buildPreviewHtml: buildPreviewHtml, LIMITS: LIM };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DNZFS = api;
})(typeof window !== "undefined" ? window : globalThis);
