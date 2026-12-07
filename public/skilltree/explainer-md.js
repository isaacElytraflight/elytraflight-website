/* Explainer prose. Math uses the same \( \) and \[ \] split as setMath in
   skilltree.js (no $ delimiters). Those spans are returned untouched so KaTeX
   sees the original TeX, including * and **. Bold runs only on the text
   between spans, after HTML escaping, and only when a ** pair closes inside
   that same segment. A lone or leftover ** stays literal. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SkilltreeExplainer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Keep the source identical to MATH_RE in skilltree.js.
  const MATH_RE = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function decodeHtml(s) {
    return String(s)
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }

  // Pair ** left to right inside one already-escaped segment.
  // An empty pair (****) and a leftover opener stay as asterisks.
  function boldHtml(text) {
    const escaped = escapeHtml(text == null ? '' : text);
    let out = '';
    let i = 0;
    while (i < escaped.length) {
      const open = escaped.indexOf('**', i);
      if (open < 0) {
        out += escaped.slice(i);
        break;
      }
      const close = escaped.indexOf('**', open + 2);
      if (close < 0 || close === open + 2) {
        out += escaped.slice(i, open + 2);
        i = open + 2;
        continue;
      }
      out += escaped.slice(i, open);
      out += '<strong>' + escaped.slice(open + 2, close) + '</strong>';
      i = close + 2;
    }
    return out;
  }

  function pieces(text) {
    text = text == null ? '' : String(text);
    const re = new RegExp(MATH_RE.source, 'g');
    const out = [];
    let last = 0;
    for (const m of text.matchAll(re)) {
      if (m.index > last) out.push({ type: 'text', html: boldHtml(text.slice(last, m.index)) });
      const display = m[2] != null;
      out.push({ type: 'math', tex: display ? m[2] : m[1], display: display });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ type: 'text', html: boldHtml(text.slice(last)) });
    return out;
  }

  return { MATH_RE, escapeHtml, decodeHtml, boldHtml, pieces };
});
