// The parts of the finder that decide what a search returns and how a card is
// written. They touch nothing on the page, so the same file runs in the browser
// and in the automated tests (test/*.test.mjs).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FinderCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ESCAPES[c]; }); }

  function num(n) { return Number(n).toLocaleString('en-US'); }

  // 950 -> "950", 1234 -> "1.2k", 12000 -> "12k", 161030 -> "161k"
  function shortNumber(n) {
    if (n >= 100000) return Math.round(n / 1000) + 'k';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function monthYear(d) { return d ? MONTHS[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4) : ''; }
  function longDate(d) { return MONTHS[Number(d.slice(5, 7)) - 1] + ' ' + Number(d.slice(8, 10)) + ', ' + d.slice(0, 4); }

  // One line of apps.json -> one project the page can search.
  // Line: [owner/repo, description, stars, language, licence, topics, updated, type, retired, purposes]
  // types and purposes (from meta.json) are optional: with them, a search also
  // matches the plain name of the group ("connector") and of the use ("marketing").
  function toApp(r, types, purposes) {
    var slash = r[0].indexOf('/');
    var owner = r[0].slice(0, slash), repo = r[0].slice(slash + 1);
    return {
      full: r[0], owner: owner, repo: repo, desc: r[1] || '', stars: r[2], lang: r[3] || '', lic: r[4] || '',
      pushed: r[6] || '', type: r[7], arch: r[8] ? 1 : 0, uses: r[9] || [],
      tagsL: tagWords(r[7], r[9] || [], types, purposes),
      ownerL: owner.toLowerCase(), repoL: repo.toLowerCase(), descL: (r[1] || '').toLowerCase(), topicsL: (r[5] || '').toLowerCase(),
      score: 0
    };
  }

  function tagWords(type, uses, types, purposes) {
    var out = '';
    if (types && types[type]) out += types[type].label + ' ' + (types[type].kind || '') + ' ';
    if (purposes) uses.forEach(function (u) { if (purposes[u]) out += purposes[u].label + ' ' + purposes[u].say + ' ' + (purposes[u].also || '') + ' '; });
    return out.toLowerCase();
  }

  // Small words that say nothing about a project. Everything listed is a free
  // Claude tool, so "free", "claude", "app" and "tool" are filler here too.
  var FILLER = {};
  ('a an the for of to in on at by with and or my me i is are be that this it its as from into about ' +
   'how do does can could would should want need find get show give looking look some any all ' +
   'best good great free app apps tool tools claude use using used thing things something').split(' ').forEach(function (w) { FILLER[w] = 1; });

  // The words of a search: lower case, punctuation trimmed, filler dropped, at most eight.
  // If the search is nothing but filler ("claude apps"), the words are kept as typed.
  function tokens(q) {
    var all = String(q || '').toLowerCase().split(/\s+/)
      .map(function (w) { return w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#.]+$/gu, ''); })
      .filter(Boolean);
    var useful = all.filter(function (w) { return !FILLER[w]; });
    return (useful.length ? useful : all).slice(0, 8);
  }

  // A word and its singular: "servers" also finds "server", "stories" finds "story".
  function forms(t) {
    var out = [t];
    if (t.length > 4 && /ies$/.test(t)) out.push(t.slice(0, -3) + 'y');
    else if (t.length > 4 && /(ch|sh|x|ss)es$/.test(t)) out.push(t.slice(0, -2));
    else if (t.length > 3 && /s$/.test(t) && !/ss$/.test(t)) out.push(t.slice(0, -1));
    return out;
  }
  // Every form of every word, for highlighting.
  function allForms(words) {
    var out = [];
    (words || []).forEach(function (t) { forms(t).forEach(function (f) { if (out.indexOf(f) === -1) out.push(f); }); });
    return out;
  }

  // The date a number of months before the collection date, as YYYY-MM-DD.
  function cutoffDate(collected, months) {
    var d = new Date(collected + 'T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth() - months);
    return d.toISOString().slice(0, 10);
  }

  function formScore(a, t) {
    var s = 0;
    if (a.repoL === t) s += 30; else if (a.repoL.indexOf(t) === 0) s += 16; else if (a.repoL.indexOf(t) !== -1) s += 10;
    if (a.topicsL.indexOf(t) !== -1) s += 5;
    if (a.tagsL && a.tagsL.indexOf(t) !== -1) s += 4;
    if (a.descL.indexOf(t) !== -1) s += 3;
    if (a.ownerL.indexOf(t) !== -1) s += 1;
    return s;
  }
  // How well one project matches one word (or its singular). 0 means it does not match.
  function wordScore(a, t) {
    var best = 0, f = forms(t);
    for (var i = 0; i < f.length; i++) { var s = formScore(a, f[i]); if (s > best) best = s; }
    return best;
  }

  // Every project that has every searched word and passes the filters.
  // opts: { tokens, hideArchived, lang, lic, since, use, anyWord }
  // With anyWord, one matching word is enough, and projects matching more words rank higher.
  function filterApps(apps, opts) {
    var words = opts.tokens || [], out = [], use = opts.use === undefined || opts.use === '' || opts.use === null ? -1 : Number(opts.use);
    for (var i = 0; i < apps.length; i++) {
      var a = apps[i];
      if (opts.hideArchived && a.arch) continue;
      if (opts.lang && a.lang !== opts.lang) continue;
      if (opts.lic && a.lic !== opts.lic) continue;
      if (opts.since && a.pushed < opts.since) continue;
      if (use >= 0 && a.uses.indexOf(use) === -1) continue;
      var score = 0, ok = true, hits = 0;
      for (var k = 0; k < words.length; k++) {
        var s = wordScore(a, words[k]);
        if (s) { hits++; score += s; }
        else if (!opts.anyWord) { ok = false; break; }
      }
      if (!ok || (words.length && !hits)) continue;
      if (opts.anyWord) score += hits * 100;
      a.score = score + Math.log(a.stars + 1) / Math.LN10 * 4;
      out.push(a);
    }
    return out;
  }

  // A search as a visitor means it: every word if anything has them all,
  // otherwise the projects that have some of the words. Returns { list, loose }.
  function findApps(apps, opts) {
    var list = filterApps(apps, opts);
    if (list.length || (opts.tokens || []).length < 2) return { list: list, loose: false };
    var some = {};
    for (var k in opts) some[k] = opts[k];
    some.anyWord = true;
    list = filterApps(apps, some);
    return { list: list, loose: list.length > 0 };
  }

  function countTypes(list, howMany) {
    var counts = [];
    for (var i = 0; i < howMany; i++) counts.push(0);
    for (var k = 0; k < list.length; k++) counts[list[k].type]++;
    return counts;
  }

  // sort: 'best' | 'stars' | 'updated' | 'name'. Without a search, best means most stars.
  function sortApps(list, sort, hasQuery) {
    var by = sort === 'best' && !hasQuery ? 'stars' : sort;
    var copy = list.slice();
    if (by === 'best') copy.sort(function (a, b) { return b.score - a.score || b.stars - a.stars; });
    else if (by === 'updated') copy.sort(function (a, b) { return a.pushed < b.pushed ? 1 : a.pushed > b.pushed ? -1 : b.stars - a.stars; });
    else if (by === 'name') copy.sort(function (a, b) { return a.repoL < b.repoL ? -1 : a.repoL > b.repoL ? 1 : 0; });
    else copy.sort(function (a, b) { return b.stars - a.stars; });
    return copy;
  }

  // The text as safe HTML, with the searched words wrapped in <mark>.
  function highlight(text, words) {
    text = String(text);
    if (!words || !words.length) return esc(text);
    var low = text.toLowerCase();
    if (low.length !== text.length) return esc(text);
    var spans = [];
    words.forEach(function (t) {
      if (!t) return;
      var i = low.indexOf(t);
      while (i !== -1 && spans.length < 40) { spans.push([i, i + t.length]); i = low.indexOf(t, i + t.length); }
    });
    if (!spans.length) return esc(text);
    spans.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', at = 0;
    spans.forEach(function (s) {
      if (s[1] <= at) return;
      var from = Math.max(s[0], at);
      out += esc(text.slice(at, from)) + '<mark>' + esc(text.slice(from, s[1])) + '</mark>';
      at = s[1];
    });
    return out + esc(text.slice(at));
  }

  // "Connector · used for marketing, writing": what a project is, in plain words.
  function kindLine(a, types, purposes) {
    var t = types[a.type] || {};
    var line = t.kind || t.label || '';
    var says = [];
    (a.uses || []).forEach(function (u) { if (purposes && purposes[u]) says.push(purposes[u].say); });
    if (says.length) line += ' · used for ' + says.join(', ');
    return line;
  }

  // One card. Everything that came from GitHub is escaped.
  function cardHtml(a, words, types, purposes) {
    var t = types[a.type] || {};
    var marks = allForms(words);
    return '<li><a class="row" href="https://github.com/' + esc(a.full) + '" target="_blank" rel="noopener">' +
      '<div><div class="kind" title="' + esc(t.blurb || '') + '">' + esc(kindLine(a, types, purposes)) + '</div>' +
      '<div class="name"><span class="owner">' + highlight(a.owner, marks) + '/</span><strong>' + highlight(a.repo, marks) + '</strong></div>' +
      (a.desc ? '<p class="desc">' + highlight(a.desc, marks) + '</p>' : '<p class="desc none">The author gave no description.</p>') +
      '<div class="meta">' +
        (a.lang ? '<span>' + esc(a.lang) + '</span>' : '') +
        '<span>' + esc(a.lic) + ' licence</span>' +
        '<span>updated ' + esc(monthYear(a.pushed)) + '</span>' +
        (a.arch ? '<span class="pill">retired</span>' : '') +
      '</div></div>' +
      '<span class="stars" aria-label="' + num(a.stars) + ' stars">★ ' + shortNumber(a.stars) + '<small>stars</small></span>' +
      '</a></li>';
  }

  return {
    esc: esc, num: num, shortNumber: shortNumber, monthYear: monthYear, longDate: longDate,
    toApp: toApp, tokens: tokens, forms: forms, allForms: allForms, cutoffDate: cutoffDate, wordScore: wordScore,
    filterApps: filterApps, findApps: findApps, countTypes: countTypes, sortApps: sortApps,
    highlight: highlight, kindLine: kindLine, cardHtml: cardHtml
  };
});
