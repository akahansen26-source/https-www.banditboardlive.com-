import fs from "node:fs"; import path from "node:path";
import { createRequire } from "node:module";
const ROOT = process.argv[2];
const require = createRequire(ROOT + "/package.json");
const { parse } = require("@babel/parser"); const traverse = require("@babel/traverse").default;
const out = new Map(); // key -> set(files)
const add = (s, f) => { s = s.replace(/\s+/g, " ").trim(); if (!keep(s)) return; if (!out.has(s)) out.set(s, new Set()); out.get(s).add(f); };
const TW = /^(?:[!-]?[a-z0-9]+(?:[-:/.\[\]%#()a-z0-9]*)?\s*)+$/;
function keep(s) {
  if (!s || s.length < 2 || s.length > 1500 || !/[A-Za-zÆØÅæøå]/.test(s)) return false;
  if (/^data:|base64/.test(s)) return false;
  if (/^https?:|^\/|^\.\/|^@|^#[0-9a-f]{3,8}$|\.(png|jpg|svg|webp|js|ts|tsx|json|css|html)$/i.test(s)) return false;
  if (/\b(select|insert|update|delete|create table|returning|where)\b.*\b(from|into|set|values|by|on)\b/i.test(s)) return false;
  if (/[{};=<>]|=>|\$\{/.test(s.replace(/\{\d+\}/g, ""))) return false;
  if (/^[a-z][a-zA-Z0-9_]*$/.test(s) && !/[æøå]/.test(s) && s.length < 4) return false;
  if (/^[a-z0-9_\-.:\/]+$/.test(s) && !/[æøå]/.test(s) && /[_\-.:\/]/.test(s)) return false; // ids
  if (/^[a-z][a-zA-Z0-9]*[A-Z][a-zA-Z0-9]*$/.test(s)) return false; // camelCase
  if (/^[A-Z0-9_]+$/.test(s) && s.length > 3 && s.includes("_")) return false;
  if (s.includes(" ") && s.split(" ").every(t => /^[!-]?[a-z0-9][-a-z0-9:/.\[\]%#()]*$/.test(t)) && /(^| )(flex|grid|p[xytblr]?-|m[xytblr]?-|text-|bg-|rounded|border|gap-|w-|h-|min-|max-|items-|justify-|font-|hover:|sm:|lg:|inline|block|hidden|absolute|relative|tabular|truncate|shadow|z-|top-|left-|size-|object-|opacity|transition|place-|content-|leading|tracking|uppercase|overflow|whitespace|cursor|outline|ring|space-|self-|order-|col-|row-|aspect|backdrop|translate|rotate|duration|ease|animate)/.test(s)) return false;
  if (/^(application|text|image)\/[a-z+.-]+/.test(s)) return false;
  return true;
}
function splitHtml(s, f) {
  if (s.length > 20000 || /^data:/.test(s)) return;
  if (!/<[a-z!\/][^>]*>/i.test(s)) return add(s, f);
  for (const m of s.matchAll(/\b(?:title|placeholder|aria-label|alt|data-tip)=["']([^"']+)["']/g)) add(m[1], f);
  for (const seg of s.replace(/<[^>]*>/g, "\u0000").split("\u0000")) add(seg.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"), f);
}
function scan(code, f, plugins) {
  let ast; try { ast = parse(code, { sourceType: "module", plugins, errorRecovery: true }); } catch (e) { console.error("parse", f, e.message); return; }
  traverse(ast, {
    StringLiteral(p) { if (p.parent.type === "ImportDeclaration" || p.parent.type === "ExportAllDeclaration" || p.parent.type==="ExportNamedDeclaration") return; if (p.parent.type === "ObjectProperty" && p.parent.key === p.node) return; if (p.parent.type==="JSXAttribute" && !/^(title|placeholder|aria-label|alt|label)$/.test(p.parent.name.name)) return; splitHtml(p.node.value, f); },
    TemplateLiteral(p) { const q = p.node.quasis.map((x) => x.value.cooked ?? x.value.raw); let s = q[0]; for (let i = 1; i < q.length; i++) s += `{${i - 1}}` + q[i]; if (p.parent.type==="JSXAttribute" && p.parent.name.name==="className") return; if (/<[a-z]/i.test(s)) { for (const part of q) splitHtml(part, f); } else { add(s, f); if (q.length>1) q.forEach(x=>add(x,f)); } },
    JSXText(p) { add(p.node.value, f); },
  });
}
function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?)$/.test(e.name) && !/\.test\./.test(e.name)) scan(fs.readFileSync(p, "utf8"), path.relative(ROOT, p), ["typescript", "jsx"]); } }
walk(path.join(ROOT, "src"));
for (const h of fs.readdirSync(path.join(ROOT, "public")).filter((x) => x.endsWith(".html"))) {
  const html = fs.readFileSync(path.join(ROOT, "public", h), "utf8"); const f = "public/" + h;
  for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)) scan(m[1], f, []);
  splitHtml(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ""), f);
}
const rows = [...out].map(([k, fs_]) => ({ k, f: [...fs_] }));
fs.writeFileSync(process.argv[3], JSON.stringify(rows, null, 1));
console.log("strings", rows.length, "chars", rows.reduce((a, r) => a + r.k.length, 0));
const byFile = {}; rows.forEach(r => r.f.forEach(f => byFile[f] = (byFile[f]||0)+1)); console.log(Object.entries(byFile).sort((a,b)=>b[1]-a[1]).slice(0,25));
