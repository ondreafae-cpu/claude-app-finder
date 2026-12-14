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
  // Line: [owner/repo, description, stars, language, licence, topics, updated, type, retired]
  function toApp(r) {
    var slash = r[0].indexOf('/');
    var owner = r[0].slice(0, slash), repo = r[0].slice(slash + 1);
    return {
      full: r[0], owner: owner, repo: repo, desc: r[1] || '', stars: r[2], lang: r[3] || '', lic: r[4] || '',
      pushed: r[6] || '', type: r[7], arch: r[8] ? 1 : 0,
      ownerL: owner.toLowerCase(), repoL: repo.toLowerCase(), descL: (r[1] || '').toLowerCase(), topicsL: (r[5] || '').toLowerCase(),
      score: 0
    };
  }

  // The words of a search, lower case, at most eight.
  function tokens(q) { return String(q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8); }

  // The date a number of months before the collection date, as YYYY-MM-DD.
  function cutoffDate(collected, months) {
    var d = new Date(collected + 'T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth() - months);
    return d.toISOString().slice(0, 10);
  }

  // How well one project matches one word. 0 means it does not match.
  function wordScore(a, t) {
    var s = 0;
    if (a.repoL === t) s += 30; else if (a.repoL.indexOf(t) === 0) s += 16; else if (a.repoL.indexOf(t) !== -1) s += 10;
    if (a.topicsL.indexOf(t) !== -1) s += 5;
    if (a.descL.indexOf(t) !== -1) s += 3;
    if (a.ownerL.indexOf(t) !== -1) s += 1;
    return s;
  }

  // Every project that has every searched word and passes the filters.
  // opts: { tokens, hideArchived, lang, lic, since }
  function filterApps(apps, opts) {
    var words = opts.tokens || [], out = [];
    for (var i = 0; i < apps.length; i++) {
      var a = apps[i];
      if (opts.hideArchived && a.arch) continue;
      if (opts.lang && a.lang !== opts.lang) continue;
      if (opts.lic && a.lic !== opts.lic) continue;
      if (opts.since && a.pushed < opts.since) continue;
      var score = 0, ok = true;
      for (var k = 0; k < words.length; k++) {
        var s = wordScore(a, words[k]);
        if (!s) { ok = false; break; }
        score += s;
      }
      if (!ok) continue;
      a.score = score + Math.log(a.stars + 1) / Math.LN10 * 4;
      out.push(a);
    }
    return out;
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

  // One card. Everything that came from GitHub is escaped.
  function cardHtml(a, words, types) {
    var t = types[a.type];
    return '<li><a class="row" href="https://github.com/' + esc(a.full) + '" target="_blank" rel="noopener">' +
      '<span class="code" title="' + esc(t.label) + '">' + esc(t.code) + '</span>' +
      '<div><div class="name"><span class="owner">' + highlight(a.owner, words) + '/</span><strong>' + highlight(a.repo, words) + '</strong></div>' +
      (a.desc ? '<p class="desc">' + highlight(a.desc, words) + '</p>' : '') +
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
    toApp: toApp, tokens: tokens, cutoffDate: cutoffDate, wordScore: wordScore,
    filterApps: filterApps, countTypes: countTypes, sortApps: sortApps,
    highlight: highlight, cardHtml: cardHtml
  };
});
