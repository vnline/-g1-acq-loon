/*
 * G1 ACQ for Loon - 同步原项目 v7.16.0 最新映射
 * 土区 20TB → com.google.one.20tb.m
 * 土区 30TB → com.google.one.30tb.m
 * 版本：1.3.0-v7.16
 */
"use strict";

var VERSION = "1.3.0-v7.16";
var TAG = "[g1-acq]";
var AI_PAGE = /^https:\/\/one\.google\.com\/ai\?/;
var ESCAPED_DOT = /\\u002[eE]|\\x2[eE]/;

var TIERS = [
  {
    name: "pro",
    sourcePrefix: "g1.ios.2tb.",
    candidates: [],
    fallback: "g1.2tb.ai.12months_ip_90p"
  },
  {
    name: "ultra20",
    source: "g1.ios.20tb.m.v2",
    candidates: ["g1.20tb.3months_ip_90p.acq", "g1.20tb.3months_ip_75p.acq"],
    fallback: "com.google.one.20tb.m"          // 最新
  },
  {
    name: "ultra30",
    source: "g1.ios.30tb.ai.pro.m",
    candidates: ["g1.ai.ultra.3months_ip_90p.acq", "g1.ai.ultra.3months_ip_75p.acq"],
    fallback: "com.google.one.30tb.m"          // 最新
  }
];

function tokenPattern() {
  return /(^|\\x[0-9A-Fa-f]{2}|\\u[0-9A-Fa-f]{4}|\\[nrtbfv]|%[0-9A-Fa-f]{2}|[^A-Za-z0-9._@%\\-])(g1(?:(?:\.|\\u002[eE]|\\x2[eE])[A-Za-z0-9_-]+)+)(?=$|[^A-Za-z0-9_.-]|\.(?![A-Za-z0-9_-]))/g;
}

function canonical(raw) {
  return raw.replace(new RegExp(ESCAPED_DOT.source, "g"), ".");
}

function encodeLike(id, raw) {
  var escape = raw.match(ESCAPED_DOT);
  return escape ? id.split(".").join(escape[0]) : id;
}

function tierFor(id) {
  var found = null;
  TIERS.forEach(function (tier) {
    if (found) return;
    var byPrefix = tier.sourcePrefix && id.indexOf(tier.sourcePrefix) === 0 && id.length > tier.sourcePrefix.length;
    if (byPrefix || tier.source === id) found = tier;
  });
  return found;
}

function idsIn(body) {
  var ids = Object.create(null);
  var pattern = tokenPattern();
  var match;
  while ((match = pattern.exec(body)) !== null) ids[canonical(match[2])] = true;
  return ids;
}

function pickTarget(tier, present) {
  var hit = tier.candidates.filter(function (id) { return present[id]; })[0];
  return hit ? { id: hit, source: "response" } : { id: tier.fallback, source: "fallback" };
}

function rewriteBody(body) {
  var present = idsIn(body);
  var targets = {};
  var tierHits = {};
  TIERS.forEach(function (tier) {
    targets[tier.name] = pickTarget(tier, present);
    tierHits[tier.name] = 0;
  });

  var replaced = [];
  var out = body.replace(tokenPattern(), function (match, before, raw) {
    var id = canonical(raw);
    var tier = tierFor(id);
    if (!tier) return match;
    tierHits[tier.name] += 1;
    replaced.push({ from: id, to: targets[tier.name].id });
    return before + encodeLike(targets[tier.name].id, raw);
  });

  var rewrites = replaced
    .map(function (r) { return r.from; })
    .filter(function (from, i, all) { return all.indexOf(from) === i; })
    .sort()
    .map(function (from) {
      var same = replaced.filter(function (r) { return r.from === from; });
      return { from: from, to: same[0].to, count: same.length };
    });

  return { body: out, hits: replaced.length, rewrites: rewrites, targets: targets, tierHits: tierHits };
}

function handle(input) {
  if (typeof input.url !== "string" || !AI_PAGE.test(input.url)) return { result: {}, logs: [] };
  if (typeof input.body !== "string") return { result: {}, logs: [TAG + " non-text body, skipped"] };

  var out = rewriteBody(input.body);
  var summary = TIERS.map(function (tier) {
    var t = out.targets[tier.name];
    var count = out.tierHits[tier.name];
    return tier.name + "=" + (count ? t.id + "(" + t.source + ") x" + count : "skipped(source not in response)");
  });
  var logs = [TAG + " hits=" + out.hits + " " + summary.join(" ")].concat(
    out.rewrites.map(function (r) { return TAG + " " + r.from + " -> " + r.to + " x" + r.count; })
  );
  return { result: out.hits ? { body: out.body } : {}, logs: logs };
}

if (typeof $done === "function") {
  (function run() {
    try {
      console.log(TAG + " v" + VERSION + " loaded");
      var out = handle({
        url: typeof $request === "object" && $request ? $request.url : undefined,
        body: typeof $response === "object" && $response ? $response.body : undefined
      });
      out.logs.forEach(function (line) { console.log(line); });
      $done(out.result);
    } catch (error) {
      console.log(TAG + " failed, response left unchanged: " + error);
      $done({});
    }
  })();
}