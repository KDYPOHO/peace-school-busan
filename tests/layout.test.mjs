// 반응형 구조(2.0.0) 기반 규칙 시험: 화면 단계 판정과 화면 규칙(CSS) 3층의 약속을 지키는지 본다.
// 브라우저 없이 도는 시험이며, 실제 화면은 tests/responsive.screen.mjs가 8개 폭으로 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { BREAKPOINTS, CONTENT_MAX, SIZES, sizeClass, watchSize } from "../www/js/layout.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFileSync(path.join(root, file), "utf8");
const LAYERS = ["ui.css", "app.css", "layout.css"]; // ① 토큰 → ③ 부품 → ② 배치 순서로 불러온다
const css = Object.fromEntries(LAYERS.map(name => [name, read("www/css/" + name)]));

// 아주 작은 CSS 읽개: 주석을 지우고 규칙마다 { 선택자, 선언 목록, 감싼 @media }를 돌려준다
function parse(text) {
  const out = [];
  const walk = (source, media) => {
    let i = 0;
    while (i < source.length) {
      const open = source.indexOf("{", i);
      if (open < 0) break;
      const head = source.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < source.length && depth) { if (source[j] === "{") depth++; else if (source[j] === "}") depth--; j++; }
      const body = source.slice(open + 1, j - 1);
      if (/^@(media|supports)\b/.test(head)) walk(body, [...media, head.replace(/\s+/g, " ")]);
      else if (head.startsWith("@")) out.push({ selector: head, media, decls: [], at: true });
      else out.push({ selector: head.replace(/\s+/g, " "), media, decls: body.split(";").map(d => d.trim()).filter(Boolean).map(d => { const k = d.indexOf(":"); return [d.slice(0, k).trim(), d.slice(k + 1).trim()]; }) });
      i = j;
    }
  };
  walk(text.replace(/\/\*[\s\S]*?\*\//g, ""), []);
  return out;
}
const rules = Object.fromEntries(LAYERS.map(name => [name, parse(css[name])]));
const widthQueries = name => [...css[name].replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\((min|max)-width\s*:\s*([\d.]+)px\)/g)].map(m => `${m[1]}-width:${m[2]}`);

test("화면 단계 판정: 600px 미만은 좁은 화면, 600~839px는 중간 화면, 840px 이상은 넓은 화면", () => {
  assert.deepEqual({ ...BREAKPOINTS }, { medium: 600, expanded: 840 });
  assert.equal(CONTENT_MAX, 1200);
  assert.deepEqual([...SIZES], ["compact", "medium", "expanded"]);
  const cases = [[0, "compact"], [320, "compact"], [599, "compact"], [599.99, "compact"], [600, "medium"], [839, "medium"], [839.5, "medium"], [840, "expanded"], [1200, "expanded"], [3840, "expanded"]];
  for (const [width, expected] of cases) assert.equal(sizeClass(width), expected, `${width}px`);
  for (const odd of [undefined, null, NaN, "", "넓음", -5]) assert.equal(sizeClass(odd), "compact", String(odd));
});

test("화면 단계 판정: 계획(안)의 시험 화면 8개 폭", () => {
  const screens = [[360, 800, "compact"], [390, 844, "compact"], [375, 667, "compact"], [375, 1024, "compact"], [744, 1133, "medium"], [820, 1180, "medium"], [1180, 820, "expanded"], [1440, 900, "expanded"]];
  for (const [width, height, expected] of screens) assert.equal(sizeClass(width), expected, `${width}x${height}`);
});

test("화면 단계 판정: 단계가 바뀔 때만 알리고 <html data-size>에 적는다", () => {
  let width = 390;
  const listeners = [];
  const win = {
    document: { documentElement: { dataset: {} } },
    matchMedia: query => {
      const min = Number(/min-width:(\d+)px/.exec(query)[1]);
      return { get matches() { return width >= min; }, addEventListener: (type, fn) => { assert.equal(type, "change"); listeners.push(fn); } };
    }
  };
  const changes = [];
  const current = watchSize((next, previous) => changes.push([previous, next]), win);
  assert.equal(win.document.documentElement.dataset.size, "compact");
  assert.equal(current(), "compact");
  assert.deepEqual(changes, [], "처음 판정은 변경으로 알리지 않는다");
  assert.equal(listeners.length, 2);

  width = 744; listeners.forEach(fn => fn());          // 세로로 든 태블릿
  assert.equal(win.document.documentElement.dataset.size, "medium");
  width = 760; listeners.forEach(fn => fn());          // 같은 단계 안의 크기 변화는 알리지 않는다
  width = 1180;                                         // 가로로 돌림: 알림이 오기 전에 물어도 최신 값을 준다
  assert.equal(current(), "expanded");
  listeners.forEach(fn => fn());
  width = 375; listeners.forEach(fn => fn());          // 창 나누기로 다시 좁아짐
  assert.deepEqual(changes, [["compact", "medium"], ["medium", "expanded"], ["expanded", "compact"]]);
  assert.equal(win.document.documentElement.dataset.size, "compact");
});

test("화면 규칙 3층: 파일은 토큰(ui)·부품(app)·배치(layout) 셋이고 모든 화면이 이 순서로 불러온다", () => {
  assert.deepEqual(readdirSync(path.join(root, "www/css")).sort(), [...LAYERS].sort());
  for (const page of ["www/index.html", "www/privacy.html", "www/terms.html"]) {
    const linked = [...read(page).matchAll(/href="css\/([\w.-]+)"/g)].map(m => m[1]);
    assert.deepEqual(linked, LAYERS, page);
  }
  const shell = /const SHELL = (\[.*?\]);/s.exec(read("www/sw.js"))[1];
  assert.deepEqual(JSON.parse(shell).filter(file => file.startsWith("css/")), LAYERS.map(name => "css/" + name), "오프라인 보관 목록");
});

test("화면 규칙 3층: !important는 0개", () => {
  for (const name of LAYERS) assert.equal((css[name].match(/!\s*important/g) || []).length, 0, name);
});

test("화면 규칙 3층: 화면 폭 분기는 배치 층에만 있고 600px·840px 두 개다", () => {
  assert.deepEqual(widthQueries("ui.css"), [], "토큰 층에는 화면 폭 분기가 없다");
  assert.deepEqual(widthQueries("app.css"), [], "부품 층에는 화면 폭 분기가 없다");
  // 360px 이하 보조 규칙(빠른 메뉴 두 칸) 하나만 예외로 둔다
  assert.deepEqual(widthQueries("layout.css"), ["max-width:360", `min-width:${BREAKPOINTS.medium}`, `min-width:${BREAKPOINTS.expanded}`]);
  const token = name => new RegExp(`--${name}\\s*:\\s*([^;]+);`).exec(css["ui.css"])[1].trim();
  assert.equal(token("bp-medium"), BREAKPOINTS.medium + "px");
  assert.equal(token("bp-expanded"), BREAKPOINTS.expanded + "px");
  assert.equal(token("content-max"), CONTENT_MAX + "px");
});

test("화면 규칙 3층: 토큰 층은 값만, 배치 층은 색·글자 모양을 정하지 않는다", () => {
  for (const rule of rules["ui.css"]) {
    if (rule.at) continue;
    assert.match(rule.selector, /^:root/, `토큰 층의 선택자: ${rule.selector}`);
    for (const [prop] of rule.decls) assert.ok(prop.startsWith("--") || prop === "color-scheme", `토큰 층의 속성: ${prop}`);
  }
  const look = /^(color|background(-color|-image)?|font(-family|-weight|-style)?|box-shadow|text-shadow|border(-color)?|(-webkit-)?backdrop-filter|filter|opacity)$/;
  for (const rule of rules["layout.css"]) {
    if (rule.media.some(m => m.includes("print"))) continue; // 인쇄용 흰 바탕은 예외
    for (const [prop, value] of rule.decls) assert.ok(!look.test(prop), `배치 층의 모양 속성: ${rule.selector} { ${prop}:${value} }`);
  }
});

test("오래된 WebView 대비: 토큰에는 max()·min()·clamp()를 넣지 않고, 배치 층의 max()에는 앞선 단순 값이 있다", () => {
  for (const rule of rules["ui.css"]) for (const [prop, value] of rule.decls) assert.ok(!/\b(max|min|clamp)\(/.test(value), `${prop}: ${value}`);
  for (const rule of rules["layout.css"]) {
    rule.decls.forEach(([prop, value], index) => {
      if (!/\b(max|min|clamp)\(/.test(value)) return;
      const plain = rule.decls.slice(0, index).some(([p, v]) => !/\b(max|min|clamp)\(/.test(v) && (p === prop || prop.startsWith(p + "-")));
      assert.ok(plain, `${rule.selector} { ${prop}:${value} } 앞에 단순 값 선언이 없음`);
    });
  }
});

test("오래된 WebView 대비: 앱 코드는 Chrome 69에 없는 globalThis를 쓰지 않는다", () => {
  // 묶음(esbuild)은 문법만 낮춰 줄 뿐 없는 이름을 채워 주지 않는다. Chrome 71부터 생긴 globalThis를 쓰면
  // 최소 지원 환경(Android 7.0, Chrome 69 WebView)에서 "globalThis is not defined"로 앱이 시작되지 않는다.
  for (const file of readdirSync(path.join(root, "www/js")).filter(name => name.endsWith(".js"))) {
    const code = read("www/js/" + file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.ok(!/\bglobalThis\b/.test(code), `www/js/${file}: globalThis 대신 window를 쓴다`);
  }
});

test("오래된 WebView 대비: 앱 코드는 Chrome 69 뒤에 생긴 함수를 쓰지 않는다", () => {
  // 문법(?., ??, ||= 등)은 묶음이 낮춰 주지만, 뒤에 생긴 함수는 그 자리에서 오류가 난다. [쓰면 안 되는 것, 생긴 Chrome 판, 대신 쓸 것]
  const NEWER = [
    [/\bObject\.fromEntries\b/, 73, "배열.reduce로 객체 만들기"],
    [/\bqueueMicrotask\b/, 71, "Promise.resolve().then(...)"],
    [/\.matchAll\(/, 73, "정규식.exec 반복"],
    [/\bPromise\.(allSettled|any)\b/, 76, "Promise.all과 개별 catch"],
    [/\.replaceAll\(/, 85, "split(...).join(...) 또는 /.../g"],
    [/\.replaceChildren\(/, 86, "innerHTML 또는 removeChild 반복"],
    [/\.at\(/, 92, "배열[배열.length - 1]"],
    [/\bObject\.hasOwn\b/, 93, "Object.prototype.hasOwnProperty.call"],
    [/\.(findLast|findLastIndex)\(/, 97, "뒤에서부터 도는 for"],
    [/\bstructuredClone\b/, 98, "JSON.parse(JSON.stringify(...))"],
    [/\.(toSorted|toReversed|toSpliced)\(/, 110, "[...배열].sort() 등"],
    [/\bcrypto\.randomUUID\b/, 92, "crypto.getRandomValues"],
    [/\bIntl\.(RelativeTimeFormat|ListFormat|DisplayNames|Segmenter)\b/, 71, "직접 만든 문구"],
    [/\b(WeakRef|AggregateError)\b/, 84, "쓰지 않기"],
    [/\bAbortSignal\.timeout\b/, 103, "AbortController와 setTimeout"]
  ];
  for (const file of readdirSync(path.join(root, "www/js")).filter(name => name.endsWith(".js"))) {
    const code = read("www/js/" + file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    for (const [pattern, since, instead] of NEWER) {
      const hit = pattern.exec(code);
      assert.equal(hit, null, `www/js/${file}: ${hit && hit[0]} 는 Chrome ${since}부터 있다 → ${instead}`);
    }
  }
});

test("출석 스캐너: 카메라 화면은 폭만 정하고 높이는 정하지 않는다 (카메라 비율 유지)", () => {
  // 계획(안) 5장: 넓은 화면에서도 스캐너는 카메라 비율을 지킨다. 높이나 비율을 정하면 화면이 찌그러지거나 잘린다.
  const video = LAYERS.flatMap(name => rules[name]).filter(rule => /#reader\b.*\bvideo\b/.test(rule.selector));
  assert.ok(video.length > 0, "#reader video 규칙이 있어야 함");
  for (const rule of video) {
    for (const [prop] of rule.decls) assert.ok(!/^((min-|max-)?height|aspect-ratio|object-fit|transform)$/.test(prop), `${rule.selector} { ${prop} } 는 카메라 비율을 바꿀 수 있다`);
  }
});

test("움직임 줄이기: 움직임(animation·transition)은 '움직임 허용' 묶음 안에서만 선언한다", () => {
  for (const name of LAYERS) {
    for (const rule of rules[name]) {
      const allowed = rule.media.some(m => /prefers-reduced-motion:\s*no-preference/.test(m));
      for (const [prop, value] of rule.decls) {
        if (!/^(animation|transition)(-|$)/.test(prop) || allowed) continue;
        assert.ok(/^(none|0s)$/.test(value), `${name}: ${rule.selector} { ${prop}:${value} }`);
      }
    }
  }
});

test("공식 로고: 화면 규칙이 심벌·시그니처를 돌리거나 기울이거나 그림자·필터·움직임을 주지 않는다", () => {
  const logo = /symbol|signature|emblem|logo|seal|\.mark\b|\.tile\b/i;
  const banned = /^(transform|rotate|skew|filter|animation|transition|box-shadow|perspective)(-|$)/;
  for (const name of LAYERS) {
    for (const rule of rules[name]) {
      if (rule.at || !rule.selector.split(",").some(sel => logo.test(sel.trim().split(/\s+/).pop()))) continue;
      for (const [prop, value] of rule.decls) assert.ok(!banned.test(prop) || value === "none", `${name}: ${rule.selector} { ${prop}:${value} }`);
    }
  }
});

test("오래된 WebView 대비: 묶지 않고 바로 불러오는 문서 화면의 코드는 Chrome 69가 읽는 문법만 쓴다", () => {
  // 처리방침·약관 화면(privacy.html·terms.html)은 js/legal.js를 묶음 없이 바로 불러온다. 묶음이 문법을 낮춰 주지 않으므로
  // Chrome 80부터 읽는 ?? 와 ?. , Chrome 85부터 읽는 ||= &&= ??= , Chrome 75부터 읽는 숫자 구분 밑줄을 쓰면 화면이 비어 버린다.
  const loaded = new Set();
  const follow = file => {
    if (loaded.has(file)) return;
    loaded.add(file);
    for (const m of read(file).matchAll(/(?:import|export)\s[^"';]*?from\s*["'](\.[^"']+)["']/g)) follow(path.posix.join(path.posix.dirname(file), m[1]));
  };
  for (const page of ["www/privacy.html", "www/terms.html"]) {
    const scripts = [...read(page).matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(m => m[1]);
    assert.equal(scripts.length, 1, `${page}: 문서 화면의 코드는 한 덩어리`);
    for (const m of scripts[0].matchAll(/from\s*["'](\.[^"']+)["']/g)) follow(path.posix.join("www", m[1]));
    assert.ok(!/\?\?|\?\.(?!\d)|(\|\||&&|\?\?)=/.test(scripts[0]), `${page}: 새 문법`);
  }
  assert.deepEqual([...loaded].sort(), ["www/js/config.js", "www/js/legal.js"], "문서 화면이 불러오는 파일");
  for (const file of loaded) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    for (const [pattern, name] of [[/\?\?/, "??"], [/\?\.(?!\d)/, "?."], [/(\|\||&&)=/, "||= &&="], [/\b\d+_\d+\b/, "숫자 구분 밑줄"]]) {
      const hit = pattern.exec(code);
      assert.equal(hit, null, `${file}: ${name} 는 Chrome 69가 읽지 못한다 (${hit && code.slice(Math.max(0, hit.index - 30), hit.index + 20).trim()})`);
    }
  }
});

test("인쇄: 수료증은 실제 상장 크기(A4 세로) 한 장에 맞추고, 인쇄 결과가 화면 설정에 따라 달라지지 않게 기준 글자 크기를 고정한다", () => {
  // 총괄 지시(2026. 12. 16.): 수료증은 실제 상장 크기 A4 세로(210×297mm)로 인쇄한다. 인쇄는 화면 폭과 무관하게 같은 결과여야 한다.
  const paper = rules["layout.css"].filter(rule => rule.at && /^@page\b/.test(rule.selector));
  assert.equal(paper.length, 1, "@page 규칙은 하나");
  assert.match(css["layout.css"].replace(/\/\*[\s\S]*?\*\//g, ""), /@page\s*\{\s*size\s*:\s*A4 portrait\s*;\s*margin\s*:\s*0\s*;?\s*\}/, "앱 화면의 종이: A4 세로, 여백 0 (수료증이 종이를 가득 채운다)");
  // 처리방침·약관은 여러 쪽이라 쪽마다 종이 여백(15mm)이 있어야 한다. 종이 규칙(@page)은 화면별로 나눠 적을 수 없어, 문서 화면이 배치 층 바로 뒤에 자기 여백을 적는다
  for (const page of ["www/privacy.html", "www/terms.html"]) assert.match(read(page), /href="css\/layout\.css"><style>@page\{size:A4 portrait;margin:15mm\}<\/style>/, `${page}: 문서 화면의 종이 여백 15mm`);
  assert.ok(!/@page/.test(read("www/index.html")), "앱 화면은 배치 층의 종이 규칙을 그대로 쓴다");
  const print = rules["layout.css"].filter(rule => rule.media.some(m => /^@media print$/.test(m)));
  const decl = (selector, prop) => { const rule = print.find(r => r.selector.split(",").map(x => x.trim()).includes(selector)); return rule ? (rule.decls.find(([p]) => p === prop) || [])[1] : undefined; };
  assert.equal(decl("html.large", "font-size"), "16px", "큰 글씨 설정이어도 인쇄의 기준 글자 크기는 16px");
  assert.equal(decl("html.large body", "font-size"), "16px", "큰 글씨 설정이어도 인쇄의 본문 글자 크기는 16px");
  assert.equal(decl("#printHost .cert", "animation"), "none", "인쇄할 수료증은 움직이지 않는다 (나타나는 움직임의 첫 장면은 투명)");
  assert.deepEqual([decl("#printHost .cert", "width"), decl("#printHost .cert", "height"), decl("#printHost .cert", "max-width")], ["210mm", "297mm", "none"], "수료증은 A4 세로 한 장 크기");
  // 앱 화면은 수료증만, 수료증 진위 확인 화면과 문서 화면은 내용을 그대로 찍는다
  assert.ok(print.some(rule => rule.selector === 'html:not([data-page="verify"]) body:not(.doc) > *:not(#printHost)' && rule.decls.some(([p, v]) => p === "display" && v === "none")), "앱 화면에서 수료증 밖의 것을 감추는 규칙");
});

test("공식 로고: 그림 상자의 폭과 높이를 함께 정하면 원본 비율로 그린다 (object-fit: contain)", () => {
  // 심벌 원본은 512x495로 정사각형이 아니다. 폭과 높이를 같은 값으로만 정하면 가로로 눌려 그려진다(비율 변형 금지).
  const fixed = value => value && value !== "auto";
  for (const name of LAYERS) {
    for (const rule of rules[name]) {
      if (rule.at || !/(\bimg|\.seal|\.signature)$/.test(rule.selector.split(",").pop().trim())) continue;
      const get = prop => (rule.decls.find(([p]) => p === prop) || [])[1];
      if (fixed(get("width")) && fixed(get("height"))) assert.equal(get("object-fit"), "contain", `${name}: ${rule.selector} 는 폭과 높이를 함께 정하므로 object-fit:contain이 있어야 함`);
    }
  }
});
