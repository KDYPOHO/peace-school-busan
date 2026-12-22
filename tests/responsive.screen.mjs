// 8개 화면 폭 자동 시험 (「앱 반응형 개발 계획(안)」 7장)
// 시연 자료(가상 참가자·운영진·심사위원)로 모든 화면을 열어, 화면 폭마다 아래를 확인한다.
//   ① 화면 단계(좁은·중간·넓은)와 메뉴 모양(하단 / 왼쪽 세로 / 왼쪽 펼침), 메뉴 이름·순서가 같은지
//   ② 가로 넘침 0, 카드 밖으로 나간 내용 0, 잘린 글자 0, 화면 아래 빈 띠 0
//   ③ 머리줄·메뉴·본문의 끝선 일치, 본문 최대 폭
//   ④ 회전·창 나누기로 단계가 바뀌어도 다시 불러오지 않고 쓰던 내용이 남는지
//   ⑤ 수강 신청 양식(3단계)이 모든 폭에서 넘치지 않고 단추까지 닿는지
//   ⑥ 개인정보 처리방침·이용약관(문서와 앱 안의 창)의 표가 화면 밖으로 나가지 않는지
//   ⑦ 목록·상세 2분할: 좁은 화면은 목록 → 상세 창, 중간·넓은 화면은 목록 | 상세 칸.
//      고른 항목이 주소(#화면/항목)에 남고, 단계가 바뀌면 보던 상세를 이어서 보여 주는지
//   ⑧ 알림함의 알림 유형(공지·문의 답변·출석·심화 결과)이 화면 단계마다 맞는 자리로 열리는지
//   ⑨ 사회적 대화(자문위원 '대화' 탭, 운영진 '과정 > 사회적 대화')가 단계·역할마다 빈 칸 없이 놓이고,
//      투표·서기 메모가 화면 단계가 바뀌어도 그대로 동작하는지
//   ⑩ 보류 중인 심화과정(config.js의 FEATURES.deep = false): 메뉴와 주소로 열리지 않는지.
//      그 화면들의 배치는 개발용 빌드의 스위치(주소의 deep=1)로 켜서 계속 확인한다
//   ⑪ 로그인 화면: 좁은 화면 1열 · 중간 화면 가운데 카드(최대 520px) · 넓은 화면 왼쪽 과정 소개 | 오른쪽 입력 양식.
//      수강 신청 양식은 넓은 화면에서 입력란 2열. 단계가 바뀌어도 쓰던 내용이 남는지
//   ⑫ 처리방침·약관: 넓은 화면은 왼쪽 목차(밀어도 자리에 남음) | 본문(최대 720px), 그 밖에는 본문만. 인쇄하면 본문이 나오는지
//   ⑬ 수료증 진위 확인 화면(주소의 verify=번호): 화면 단계마다 가운데 카드, 인쇄하면 확인 결과만
//   ⑭ 수료증 인쇄: 실제 상장 크기(A4 세로 210×297mm) 한 장이고, 화면 폭·큰 글씨·움직임 설정과 무관하게 같은 결과인지
//
// 실행:  PSB_BUILD_MODE=development npm run build:web && npm run test:responsive
// 선택:  PSB_BROWSERS=chromium,webkit (기본) · PSB_CHROMIUM=<Chromium 실행 파일> · PSB_SIZES=360x800,1440x900
//        PSB_SHOTS=<폴더> 를 주면 화면 사진을 <폴더>/<브라우저>/<폭>/<화면>.png 로 남긴다.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { extname, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { sizeClass } from '../www/js/layout.js';
import { APP, DEEP, LECTURES, PASS_COUNT } from '../www/js/config.js';

const root = resolve('www');
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json'
};
// 계획(안) 7장의 시험 화면 8개
const PLAN = [
  [360, 800, '안드로이드 기본'], [390, 844, '아이폰'], [375, 667, '작은 아이폰'], [375, 1024, 'iPad 화면 나누기 1/3'],
  [744, 1133, 'iPad mini 세로'], [820, 1180, 'iPad 세로'], [1180, 820, 'iPad 가로'], [1440, 900, 'PC·Mac']
];
// 보조: 단계가 바뀌는 경계와 큰 모니터
const EXTRA = [[599, 900, '좁은 화면의 끝'], [600, 960, '중간 화면의 시작'], [839, 1000, '중간 화면의 끝'], [840, 1000, '넓은 화면의 시작'], [1920, 1080, '큰 모니터']];
const picked = (process.env.PSB_SIZES || '').split(',').filter(Boolean);
const sizes = [...PLAN, ...EXTRA]
  .map(([width, height, label]) => ({ width, height, label, key: `${width}x${height}`, size: sizeClass(width) }))
  .filter(s => !picked.length || picked.includes(s.key));
const engines = (process.env.PSB_BROWSERS || 'chromium,webkit').split(',').filter(Boolean);
const shots = process.env.PSB_SHOTS ? resolve(process.env.PSB_SHOTS) : null;

const MENU = {
  p: ['홈', '대화', '과정', '수강증', '소식', '나'],   // 시연 참가자는 인증된 자문위원: '대화' 탭이 보인다
  a: ['할 일', '참가자', '출석', '소통', '과정'],
  j: ['심사']
};
// 상세 열기: 좁은 화면에서는 창이 뜨고, 중간·넓은 화면에서는 목록 옆 상세 칸에 보인다
const openDetail = selector => async (page, screen) => {
  await page.locator(selector).first().click();
  await page.locator(screen.size === 'compact' ? '.sheet' : 'main#view > .split [aria-current="true"]').waitFor();
};
// 역할마다 돌아볼 화면: [이름, 여는 방법, 종류, 중간·넓은 화면에서 보여야 하는 2분할(화면에 따라 다르면 함수)]
//   종류 'sheet'  = 어느 화면에서나 창
//        'detail' = 좁은 화면은 창, 중간·넓은 화면은 상세 칸
const SCREENS = {
  p: [
    ['홈', async page => tab(page, 'home')],
    ['대화', async page => tab(page, 'dlg')],
    ['과정-기본', async page => tab(page, 'sched'), '', 'lec'],
    ['과정-강의 안내', openDetail('main [data-lec]'), 'detail', 'lec'],
    ['수강증', async page => tab(page, 'att')],
    ['소식', async page => tab(page, 'ai'), '', 'notice'],
    ['소식-공지', openDetail('main [data-notice]'), 'detail', 'notice'],
    ['나', async page => tab(page, 'me')],
    ['알림함 창', async page => { await page.locator('#bellBtn').click(); await page.locator('.sheet').waitFor(); }, 'sheet']
  ],
  a: [
    ['할 일', async page => tab(page, 'dash')],
    ['참가자-승인 대기', async page => tab(page, 'people')],
    ['참가자-명단', async page => { await page.locator('[data-psub="list"]').click(); }, '', 'user'],
    ['참가자-상세', openDetail('#pList [data-user]'), 'detail', 'user'],
    ['출석', async page => tab(page, 'scan')],
    ['소통', async page => tab(page, 'noti'), '', 'q'],
    ['과정-사회적 대화', async page => tab(page, 'course')],
    ['과정-강의', async page => { await page.locator('[data-csub="lec"]').click(); }],
    ['과정-해커톤 심사', async page => { await page.locator('[data-csub="judge"]').click(); }, '', 'jteam'],
    ['과정-운영 설정', async page => { await page.locator('[data-csub="staffs"]').click(); }, '', screen => (screen.size === 'expanded' ? 'cert' : '')]
  ],
  j: [['심사', async page => tab(page, 'judge'), '', 'jteam']]
};
// 보류 중인 심화과정 화면: config.js의 FEATURES.deep이 false라 메뉴에 없다(사무처가 새 일정을 정할 때까지 보류).
// 다시 켰을 때 배치가 어긋나 있지 않도록, 개발용 빌드에서만 듣는 스위치(주소의 deep=1)로 켜서 같은 확인을 한다.
const HELD = 'demo=seed&deep=1';
const HELD_SCREENS = {
  p: [['과정-심화', async page => { await tab(page, 'sched'); await page.locator('[data-ssub="deep"]').click(); }]],
  a: [
    ['과정-심화 선발', async page => { await tab(page, 'course'); await page.locator('[data-csub="deep"]').click(); }],
    ['과정-심화 운영', async page => { await page.locator('[data-csub="deepops"]').click(); }]
  ]
};
const ROLE_NAMES = { p: '참가자', a: '운영진', j: '심사위원' };

let server, origin;
const browsers = {};

before(async () => {
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    try {
      assert.ok(file.startsWith(root + sep));
      const bytes = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
      response.end(bytes);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  const runtime = await readFile(resolve(root, 'vendor/runtime.js'), 'utf8').catch(() => '');
  assert.match(runtime, /"mode":"development"/, '먼저 PSB_BUILD_MODE=development npm run build:web 으로 시험용 묶음을 만들어야 함 (시연판은 npm run test:layout)');
  for (const engine of engines) {
    assert.ok(['chromium', 'webkit'].includes(engine), `모르는 브라우저: ${engine}`);
    browsers[engine] = engine === 'chromium'
      ? await chromium.launch(process.env.PSB_CHROMIUM ? { executablePath: process.env.PSB_CHROMIUM } : {})
      : await webkit.launch();
  }
});
after(async () => {
  await Promise.all(Object.values(browsers).map(browser => browser.close()));
  server?.close();
});

async function open(engine, { width, height }, query) {
  const context = await browsers[engine].newContext({
    viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 840,
    reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul'
  });
  context.setDefaultTimeout(15_000);
  // 바깥 서버(글꼴 등)에는 나가지 않는다
  await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(`${origin}/?${query}&lang=ko`, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  await page.locator('#splash').waitFor({ state: 'hidden' });
  return { context, page, errors };
}
async function openDocument(engine, { width, height }) {
  const context = await browsers[engine].newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 840, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  context.setDefaultTimeout(15_000);
  await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}
// 문서(처리방침·약관)를 잰다
function measureDocument() {
  const doc = document.documentElement, vw = window.innerWidth;
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const token = name => parseFloat(getComputedStyle(doc).getPropertyValue(name)) || 0;
  const words = el => el.textContent.trim().replace(/\s+/g, ' ');
  const outside = [...document.body.querySelectorAll('*')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0.5 && b.height > 0.5 && (b.right > vw + 1 || b.left < -1); })
    .map(el => `${el.tagName.toLowerCase()} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`);
  // 목차: 보이는지와 자리, 항목(글자·가는 곳), 지금 읽는 조 표시
  const toc = document.getElementById('toc'), links = [...toc.querySelectorAll('a')], heads = [...document.querySelectorAll('#doc h2')];
  const tocShown = getComputedStyle(toc).display !== 'none';
  return {
    vw, vh: window.innerHeight, overflowX: Math.max(doc.scrollWidth, document.body.scrollWidth) - vw, outside,
    text: box(document.getElementById('doc')), tables: [...document.querySelectorAll('table')].map(box),
    readMax: token('--read-max'), gutter: token('--gutter'), menuWidth: token('--menu-w'),
    toc: tocShown ? box(toc) : null, tocPosition: getComputedStyle(toc).position,
    links: links.map(words), targets: links.map(a => a.getAttribute('href')),
    heads: heads.map(words), ids: heads.map(h => '#' + h.id),
    linkHeights: tocShown ? links.map(a => a.getBoundingClientRect().height) : [],
    current: links.filter(a => a.hasAttribute('aria-current')).map(words),
    hash: location.hash
  };
}
async function enterDemo(engine, screen, role, query = 'demo=seed') {
  const session = await open(engine, screen, query);
  await session.page.locator(`#demoCard [data-demo="${role}"]`).click();
  await session.page.locator('nav.tabs [data-tab]').first().waitFor();
  await session.page.locator('#splash').waitFor({ state: 'detached' });
  return session;
}
async function tab(page, key) {
  await page.locator(`nav.tabs [data-tab="${key}"]`).click();
  await page.locator(`main#view[data-view="${key}"]`).waitFor();
}
async function settle(page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
async function shoot(page, engine, screen, name) {
  if (!shots) return;
  const dir = resolve(shots, engine, screen.key);
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, name.replace(/[^\w가-힣-]+/g, '_') + '.png') });
}

// 브라우저 안에서 화면을 잰다 (숫자만 돌려주고 판정은 밖에서 한다)
function measure() {
  const doc = document.documentElement, vw = window.innerWidth, vh = window.innerHeight;
  const q = selector => document.querySelector(selector);
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const shown = el => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const b = el.getBoundingClientRect(); return b.width > 0.5 && b.height > 0.5; };
  const label = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : ''} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
  const token = name => parseFloat(getComputedStyle(doc).getPropertyValue(name)) || 0;
  const SCROLL_X = '.table-wrap,.chips.scroll';          // 일부러 가로로 미는 칸
  const DECOR = '.hero,.bar,.ring,.toggle,.sr-only,#reader,.cert,.qr'; // 꾸밈을 잘라 내는 상자 (글자가 잘리는 곳이 아님)
  const main = q('main#view'), auth = q('.auth'), sheet = q('.sheet'), area = sheet || main || auth;
  const outside = [], clipped = [];
  const boxes = [...area.querySelectorAll('.card,.stat'), ...(sheet ? [sheet] : [])];
  for (const card of boxes) {
    if (!shown(card)) continue;
    const c = card.getBoundingClientRect();
    for (const el of card.querySelectorAll('*')) {
      if (!shown(el) || (el.parentElement.closest(SCROLL_X) && card.contains(el.parentElement.closest(SCROLL_X)))) continue;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      const b = el.getBoundingClientRect();
      if (b.right > c.right + 1 || b.left < c.left - 1) outside.push(label(el));
    }
  }
  for (const el of area.querySelectorAll('*')) {
    if (!shown(el) || el.matches(DECOR) || el.closest('.sr-only')) continue;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) continue;   // 입력 칸은 긴 값을 칸 안에서 밀어 본다
    const cs = getComputedStyle(el);
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) clipped.push(label(el));
  }
  const nav = q('nav.tabs'), top = q('header.top');
  const mainStyle = main ? getComputedStyle(main) : null;
  const buttons = nav ? [...nav.querySelectorAll('button[data-tab]')] : [];
  return {
    vw, vh, size: document.documentElement.dataset.size,
    pageOverflowX: doc.scrollWidth - vw, pageOverflowY: doc.scrollHeight - vh,
    areaOverflowX: area.scrollWidth - area.clientWidth,
    phone: box(q('.phone')), top: box(top), main: box(main), nav: box(nav), auth: box(auth), sheet: box(sheet),
    mark: box(q('.top .mark')), bell: box(q('#bellBtn')),
    mainDisplay: mainStyle && mainStyle.display,
    mainColumns: mainStyle && mainStyle.display === 'grid' ? mainStyle.gridTemplateColumns.split(' ').length : 1,
    mainPadLeft: mainStyle ? parseFloat(mainStyle.paddingLeft) : 0, mainPadRight: mainStyle ? parseFloat(mainStyle.paddingRight) : 0,
    children: main ? [...main.children].filter(shown).map(box) : [],
    authChildren: auth ? [...auth.children].filter(shown).map(box) : [],
    menu: buttons.map(b => ({ name: b.querySelector('span').textContent.trim(), box: box(b), icon: box(b.querySelector('svg')), text: box(b.querySelector('span')), current: b.getAttribute('aria-current') === 'page' })),
    indicator: box(q('nav.tabs .ind')),
    tokens: { rail: token('--rail-w'), menu: token('--menu-w'), contentMax: token('--content-max'), gutter: token('--gutter'), gutterWide: token('--gutter-wide') },
    split: !!q('main#view > .split'),
    outside, clipped
  };
}
// 목록·상세 2분할을 잰다
function measureSplit() {
  const text = el => (el ? el.textContent.trim().replace(/\s+/g, ' ') : '');
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const split = document.querySelector('main#view > .split'), sheet = document.querySelector('.sheet');
  const base = { hash: location.hash, sheet: sheet ? text(sheet) : null, focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName.toLowerCase() : '' };
  if (!split) return { ...base, split: false };
  const [list, pane] = split.children;
  return {
    ...base, split: true, kind: split.dataset.split, list: box(list), pane: box(pane), view: box(document.querySelector('main#view')),
    paneText: text(document.querySelector('#detailPane')), current: text(split.querySelector('[aria-current="true"]')),
    sticky: getComputedStyle(pane).position
  };
}

const near = (actual, expected, message, tolerance = 1) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} (기대 ${expected})`);

// 모든 화면에 공통인 확인: 넘침·잘림·빈 띠
function checkScreen(m, screen, where) {
  assert.equal(m.size, screen.size, `${where}: 화면 단계`);
  assert.ok(m.pageOverflowX <= 0, `${where}: 문서가 가로로 ${m.pageOverflowX}px 넘침`);
  assert.ok(m.pageOverflowY <= 0, `${where}: 문서가 세로로 ${m.pageOverflowY}px 넘침 (앱 틀은 화면 높이에 딱 맞아야 함)`);
  assert.ok(m.areaOverflowX <= 1, `${where}: 본문이 가로로 ${m.areaOverflowX}px 넘침`);
  assert.deepEqual(m.outside, [], `${where}: 카드 밖으로 나간 내용`);
  assert.deepEqual(m.clipped, [], `${where}: 잘린 내용`);
  near(m.phone.x, 0, `${where}: 앱 틀 왼쪽`); near(m.phone.y, 0, `${where}: 앱 틀 위`);
  near(m.phone.w, m.vw, `${where}: 앱 틀 폭`); near(m.phone.h, m.vh, `${where}: 앱 틀 높이 (아래 빈 띠 0)`);
}

// 메뉴가 있는 화면의 틀 확인: 메뉴 모양·끝선·본문 폭
function checkFrame(m, screen, role, where) {
  assert.deepEqual(m.menu.map(item => item.name), MENU[role], `${where}: 메뉴 이름과 순서`);
  assert.equal(m.menu.filter(item => item.current).length, 1, `${where}: 지금 화면 표시는 하나`);
  for (const item of m.menu) {
    assert.ok(item.box.w >= 44 && item.box.h >= 44, `${where}: 메뉴 '${item.name}' 누르는 곳 ${item.box.w}x${item.box.h} (44 이상)`);
    assert.ok(item.box.x >= m.nav.x - 1 && item.box.right <= m.nav.right + 1, `${where}: 메뉴 '${item.name}'가 메뉴 칸 안에 있어야 함`);
  }
  near(m.top.x, 0, `${where}: 머리줄 왼쪽`); near(m.top.w, m.vw, `${where}: 머리줄 폭`); near(m.top.y, 0, `${where}: 머리줄 위`);
  const current = m.menu.find(item => item.current);
  if (screen.size === 'compact') {
    // 하단 메뉴 + 1열 (1.9.0과 같은 자리)
    near(m.nav.x, 12, `${where}: 하단 메뉴 왼쪽`); near(m.nav.w, m.vw - 24, `${where}: 하단 메뉴 폭`);
    near(m.nav.bottom, m.vh - 10, `${where}: 하단 메뉴 아래`);
    assert.ok(m.nav.y >= m.main.bottom - 1, `${where}: 메뉴는 본문 아래`);
    assert.ok(new Set(m.menu.map(item => Math.round(item.box.y))).size === 1, `${where}: 메뉴 단추는 가로 한 줄`);
    for (const item of m.menu) assert.ok(item.text.y >= item.icon.bottom - 1, `${where}: 메뉴 '${item.name}'는 아이콘 아래 이름`);
    assert.equal(m.mainDisplay, 'flex', `${where}: 본문은 1열`);
    assert.equal(m.split, false, `${where}: 좁은 화면에는 2분할이 없어야 함 (목록 → 상세 창)`);
    near(m.main.x, 0, `${where}: 본문 왼쪽`); near(m.main.w, m.vw, `${where}: 본문 폭`);
    near(m.main.y, m.top.bottom, `${where}: 본문은 머리줄 바로 아래`);
    for (const child of m.children) { near(child.x, 16, `${where}: 카드 왼쪽`); near(child.w, m.vw - 32, `${where}: 카드 폭`); }
    near(m.indicator.h, 3, `${where}: 메뉴 표시 줄 높이`); near(m.indicator.x + m.indicator.w / 2, current.box.x + current.box.w / 2, `${where}: 메뉴 표시 줄은 지금 단추 가운데`);
    return;
  }
  // 왼쪽 메뉴
  const wide = screen.size === 'expanded';
  near(m.nav.w, wide ? m.tokens.menu : m.tokens.rail, `${where}: 왼쪽 메뉴 폭`);
  assert.ok(m.nav.right <= m.main.x + 1, `${where}: 메뉴는 본문 왼쪽`);
  assert.ok(m.nav.y >= m.top.bottom - 1, `${where}: 메뉴는 머리줄 아래`);
  assert.ok(m.nav.bottom <= m.vh, `${where}: 메뉴가 화면 안에 있어야 함`);
  assert.ok(new Set(m.menu.map(item => Math.round(item.box.x))).size === 1, `${where}: 메뉴 단추는 세로 한 줄`);
  for (const item of m.menu) {
    if (wide) assert.ok(item.text.x >= item.icon.right && Math.abs((item.text.y + item.text.h / 2) - (item.icon.y + item.icon.h / 2)) <= 3, `${where}: 펼침 메뉴 '${item.name}'는 아이콘 옆에 이름`);
    else assert.ok(item.text.y >= item.icon.bottom - 1, `${where}: 세로 메뉴 '${item.name}'는 아이콘 아래 이름`);
  }
  near(m.indicator.w, 3, `${where}: 메뉴 표시 줄 폭`); near(m.indicator.y + m.indicator.h / 2, current.box.y + current.box.h / 2, `${where}: 메뉴 표시 줄은 지금 단추 옆`);
  // 끝선: 머리줄 심벌 = 메뉴 왼쪽, 머리줄 알림함 = 본문 오른쪽
  const edge = Math.max(wide ? m.tokens.gutterWide : m.tokens.gutter, (m.vw - (m.tokens.menu + 16 + m.tokens.contentMax)) / 2);
  near(m.nav.x, wide ? edge : m.tokens.gutter, `${where}: 메뉴 왼쪽 끝`);
  near(m.mark.x, m.nav.x, `${where}: 머리줄 심벌과 메뉴의 왼쪽 끝선`);
  const bodyRight = m.main.right - m.mainPadRight;
  near(m.bell.right, bodyRight, `${where}: 머리줄 알림함과 본문의 오른쪽 끝선`);
  near(m.vw - bodyRight, wide ? edge : m.tokens.gutter, `${where}: 본문 오른쪽 여백`);
  const bodyWidth = bodyRight - (m.main.x + m.mainPadLeft);
  assert.ok(bodyWidth <= m.tokens.contentMax + 1, `${where}: 본문 폭 ${bodyWidth}px (최대 ${m.tokens.contentMax}px)`);
  if (wide && m.vw >= m.tokens.menu + 16 + m.tokens.contentMax + 2 * m.tokens.gutterWide) near(bodyWidth, m.tokens.contentMax, `${where}: 큰 화면에서 본문은 최대 폭`);
  near(m.main.right, m.vw, `${where}: 본문 밀림 막대는 화면 오른쪽 끝`);
  assert.equal(m.mainDisplay, 'grid', `${where}: 본문은 칸 나눔`);
  assert.ok(m.mainColumns >= 2, `${where}: 본문 2열 이상 (${m.mainColumns}열)`);
  for (const child of m.children) assert.ok(child.x >= m.main.x + m.mainPadLeft - 1 && child.right <= bodyRight + 1, `${where}: 카드가 본문 칸 안에 있어야 함`);
}

// 2열 이상으로 놓는 화면에는 옆 칸이 빈 카드가 없어야 한다: 한 줄에 혼자 놓인 카드는 한 줄 전체를 쓴다.
// 같은 모양의 카드를 줄지어 놓는 화면의 마지막 줄은 예외다 (강의 5개를 2열로 놓으면 마지막에 하나가 남는다).
const LAST_ROW_MAY_END_EARLY = new Set(['운영진 과정-강의']);
function checkNoGap(m, where) {
  const bodyWidth = m.main.right - m.mainPadRight - (m.main.x + m.mainPadLeft);
  const alone = m.children.filter(card => card.w < bodyWidth - 2 && !m.children.some(other => other !== card && other.y < card.bottom - 4 && other.bottom > card.y + 4));
  const lastTop = Math.max(...m.children.map(card => card.y));
  const found = LAST_ROW_MAY_END_EARLY.has(where) ? alone.filter(card => card.y < lastTop - 1) : alone;
  assert.equal(found.length, 0, `${where}: 옆 칸이 빈 카드 ${found.length}개 (카드 폭 ${found.map(card => Math.round(card.w))} · 본문 폭 ${Math.round(bodyWidth)})`);
}

// 중간·넓은 화면의 2분할: 왼쪽 목록 | 오른쪽 상세 칸 (창이 아님)
function checkSplit(s, kind, where) {
  assert.ok(s.split, `${where}: 목록·상세 2분할이 있어야 함`);
  assert.equal(s.kind, kind, `${where}: 2분할 종류`);
  assert.equal(s.sheet, null, `${where}: 상세는 창이 아니라 오른쪽 칸에 보여야 함`);
  assert.ok(s.list.right <= s.pane.x + 1, `${where}: 목록은 왼쪽, 상세는 오른쪽`);
  assert.ok(s.list.w >= 200 && s.pane.w >= 200, `${where}: 목록 ${s.list.w}px · 상세 ${s.pane.w}px (각 200px 이상)`);
  near(s.list.y, s.pane.y, `${where}: 목록과 상세의 위쪽 끝선`);
  assert.equal(s.sticky, 'sticky', `${where}: 상세 칸은 목록을 밀어도 화면에 남아야 함`);
  assert.ok(s.pane.h <= s.view.h + 1, `${where}: 상세 칸 ${s.pane.h}px가 본문 높이 ${s.view.h}px보다 크면 안 됨`);
  assert.ok(s.pane.bottom <= s.view.bottom + 1, `${where}: 상세 칸이 처음 자리에서 화면 아래로 넘치면 안 됨 (아래 ${s.pane.bottom} > 본문 아래 ${s.view.bottom})`);
}

// 본문 안의 상자들을 잰다: { 이름: 선택자 } → { 이름: 상자 | null }와 본문 칸의 모양
function measureBoxes(selectors) {
  const view = document.querySelector('main#view'), cs = getComputedStyle(view);
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const out = {
    roomy: view.hasAttribute('data-roomy'), layout: view.dataset.layout || '',
    bodyWidth: view.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
    columns: cs.display === 'grid' ? cs.gridTemplateColumns.split(' ').length : 1,
    view: box(view)
  };
  for (const [name, selector] of Object.entries(selectors)) out[name] = box(view.querySelector(selector));
  return out;
}
// 본문 칸이 이 폭 이상이면 3열 배치 (www/js/app.js의 ROOMY와 같은 값). 넓은 화면 단계라도 창이 약 1,100px보다 좁으면 2열로 놓는다.
const ROOMY = 820;
const GAP = 16;   // 카드 사이 (--s4)
const leftOf = (a, b, message) => assert.ok(a && b && a.right <= b.x + 1, `${message}: 왼쪽 것의 오른쪽 끝 ${a && a.right} · 오른쪽 것의 왼쪽 끝 ${b && b.x}`);
const above = (a, b, message) => assert.ok(a && b && a.bottom <= b.y + 1, `${message}: 위 것의 아래 끝 ${a && a.bottom} · 아래 것의 위 끝 ${b && b.y}`);
const sameTop = (a, b, message) => { assert.ok(a && b, `${message}: 두 상자가 다 있어야 함`); near(a.y, b.y, message); };
// 화면별 배치를 보는 크기: 좁은 화면 · 중간 화면 · 넓은 화면(좁은 창) · 넓은 화면(넉넉한 창) 둘
const LAYOUT_SIZES = [[390, 844], [744, 1133], [1024, 768], [1180, 820], [1440, 900]];
// 시연 자료에는 수료 요건(4강 이상)을 채운 참가자와 심화 선발자가 없다. 가상 참가자 6명에게 1~4강 출석과 선발 결과를 더한다.
function addDemoGraduates() {
  const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), now = Date.now();
  const ids = Object.keys(data.users).filter(uid => data.users[uid].approvalStatus === 'approved' && uid !== data.me.uid).slice(0, 6);
  for (const uid of ids) {
    for (const n of [1, 2, 3, 4]) data.attendance[`${n}_${uid}`] = { uid, lecture: n, method: 'qr', at: now };
    data.deepApps[uid] = { uid, essay: '화면 시험용 지원서', theme: '기타', arrival: '아직 모름', status: 'selected', at: now - 86400000, decidedAt: now - 3600000 };
  }
  localStorage.setItem(key, JSON.stringify(data));
  return { names: ids.map(uid => data.users[uid].name), selected: Object.values(data.deepApps).filter(app => app.status === 'selected').length };
}

// 사회적 대화 시연 자료를 바꾼다(브라우저 안에서 실행): 단계(phase)와 시연 참가자의 자리(kind)
//   kind: 'scribe'(서기) | 'member'(진행자도 서기도 아닌 자문위원) | 'none'(테이블 배정 없음). 시연 자료 그대로는 1번 테이블 진행자
// 'voting'·'setup'은 표·배정을 지우므로 되돌릴 수 없다(맨 뒤에 쓴다).
function setDialogue([phase, kind]) {
  const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), me = data.me.uid, g = data.dlg;
  g.state.phase = phase;
  if (phase === 'setup' || phase === 'voting') { g.tables = []; g.assign = {}; g.state.startAt = null; delete g.votes[me]; }
  const table = g.tables.find(t => t.n === g.assign[me]);
  if (table) {
    const others = Object.keys(g.assign).filter(uid => g.assign[uid] === table.n && uid !== me);
    if (kind === 'scribe') { table.facilitator = others[0]; table.scribe = me; }
    if (kind === 'member' || kind === 'none') { table.facilitator = others[0]; table.scribe = others[1] || ''; }
    if (kind === 'none') delete g.assign[me];
  }
  localStorage.setItem(key, JSON.stringify(data));
  return { phase: g.state.phase, tables: g.tables.length, mine: g.assign[me] || null };
}
// 시연 참가자를 자문위원이 아닌 참가자로 바꾼다(브라우저 안에서 실행)
function makeNonMember() {
  const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), me = data.me.uid;
  Object.assign(data.users[me], { memberType: '일반 청년', memberTerm: '', memberVerified: '' });
  localStorage.setItem(key, JSON.stringify(data));
}
// 시연 저장소를 바꾼 뒤 다시 연다 (들어와 있던 계정으로 이어진다)
async function reopen(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('nav.tabs [data-tab]').first().waitFor();
  await page.locator('#splash').waitFor({ state: 'detached' });
}

function checkSheet(m, screen, where) {
  assert.ok(m.sheet, `${where}: 창이 열려 있어야 함`);
  assert.ok(m.sheet.x >= -1 && m.sheet.right <= m.vw + 1 && m.sheet.y >= -1 && m.sheet.bottom <= m.vh + 1, `${where}: 창이 화면 안에 있어야 함`);
  if (screen.size === 'compact') { near(m.sheet.bottom, m.vh, `${where}: 창은 아래에서 올라옴`); near(m.sheet.w, Math.min(m.vw, 420), `${where}: 창 폭`); }
  else { near(m.sheet.x + m.sheet.w / 2, m.vw / 2, `${where}: 창은 화면 가운데`); assert.ok(m.sheet.y > 0 && m.sheet.bottom < m.vh, `${where}: 창 위아래에 여백`); }
}

// 운영진 출석의 강의 선택 상자를 잰다. 선택 상자는 글자처럼 꺾이지 않아서, 제목 옆 자리가 좁으면 줄 밖으로 밀려 나간다
// (WebKit은 선택 상자가 더 넓어 카드 밖까지 나갔다). 카드가 아니라 줄을 기준으로 재서 Chromium에서도 잡는다.
function measureScanPicker() {
  const picker = document.querySelector('#scanL'), row = picker.parentElement, title = row.querySelector('h2');
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, h: b.height, right: b.right, bottom: b.bottom }; };
  return { row: box(row), picker: box(picker), title: box(title), lineHeight: parseFloat(getComputedStyle(title).lineHeight), roomy: document.querySelector('main#view').hasAttribute('data-roomy') };
}
function checkScanPicker(s, where) {
  assert.ok(s.picker.x >= s.row.x - 1 && s.picker.right <= s.row.right + 1, `${where}: 강의 선택 상자가 줄 밖으로 나감 (줄 ${s.row.x}~${s.row.right}, 선택 상자 ${s.picker.x}~${s.picker.right})`);
  assert.ok(s.title.h < s.lineHeight * 1.5, `${where}: 제목 '회차별 출석'은 한 줄이어야 함 (높이 ${s.title.h})`);
  if (s.roomy) assert.ok(s.picker.y >= s.title.bottom - 1, `${where}: 3열에서는 강의 선택 상자가 제목 아래 줄에 있어야 함`);
}

// 로그인 화면을 잰다: 넓은 화면의 두 칸(과정 소개 | 입력 양식), 입력 양식 카드, 공식 시그니처의 비율
function measureLogin() {
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const auth = document.querySelector('.auth'), q = selector => auth.querySelector(selector), signature = q('img.signature');
  // 그림이 그려지는 자리: 테두리 상자에서 흰 바탕 여백(padding)을 뺀다
  const drawn = img => { const b = img.getBoundingClientRect(), cs = getComputedStyle(img), n = value => parseFloat(value) || 0; return (b.width - n(cs.paddingLeft) - n(cs.paddingRight)) / (b.height - n(cs.paddingTop) - n(cs.paddingBottom)); };
  return {
    layout: auth.dataset.layout, pair: box(q('.auth-pair')), side: box(q('.auth-side')), main: box(q('.auth-main')),
    logo: box(q('.logo')), intro: box(q('.auth-intro')),
    card: box([...auth.querySelectorAll('section.card:not(.auth-intro)')].find(card => !card.hidden)),
    lectures: [...auth.querySelectorAll('.auth-intro [role="listitem"] .k')].map(el => el.textContent.trim()),
    signature: { shown: drawn(signature), natural: signature.naturalWidth / signature.naturalHeight }
  };
}
// 수강 신청 양식의 입력란을 잰다: { 입력 칸 id: 그 입력란(이름표 포함)의 상자 }
function measureFields(ids) {
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const form = document.querySelector('#obForm'), style = getComputedStyle(form);
  const out = { form: { x: form.getBoundingClientRect().left + parseFloat(style.paddingLeft), right: form.getBoundingClientRect().right - parseFloat(style.paddingRight) } };
  out.form.w = out.form.right - out.form.x;
  for (const id of ids) { const field = document.getElementById(id); out[id] = box(field && field.closest('label.f')); }
  return out;
}
// 넓은 화면은 입력란 2열, 좁은·중간 화면은 1열 (계획(안) 5장 '신청')
function checkFieldPair(f, left, right, screen, where) {
  if (screen.size === 'expanded') {
    sameTop(f[left], f[right], `${where}: 넓은 화면은 입력란 2열 (#${left} | #${right})`);
    leftOf(f[left], f[right], `${where}: #${left} | #${right}`);
    near(f[left].w, f[right].w, `${where}: 두 입력란의 폭은 같아야 함`, 2);
    near(f[left].x, f.form.x, `${where}: 왼쪽 입력란의 왼쪽 끝`); near(f[right].right, f.form.right, `${where}: 오른쪽 입력란의 오른쪽 끝`);
  } else {
    above(f[left], f[right], `${where}: 좁은·중간 화면은 입력란 1열 (#${left} 아래 #${right})`);
    near(f[left].w, f.form.w, `${where}: #${left} 입력란은 한 줄 전체`, 2); near(f[right].w, f.form.w, `${where}: #${right} 입력란은 한 줄 전체`, 2);
  }
}

// 시연 참가자를 수료 상태로 만든다(브라우저 안에서 실행): 수료 기준만큼 출석을 채우고 발급 대장에 올린다.
// 발급 대장에는 실제처럼 가린 이름만 적는다. 돌려주는 값은 수료증 번호
const MASKED_NAME = '시○ 참○자';
function makeGraduate([count, name]) {
  const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), me = data.me.uid, no = data.users[me].no;
  for (let n = 1; n <= count; n++) data.attendance[`${n}_${me}`] = { uid: me, lecture: n, method: 'qr', at: 0, by: 'demo_admin' };
  data.certs = data.certs || {};
  data.certs[no] = { name, course: '기본과정', year: 2027, issuedAt: 0 };
  localStorage.setItem(key, JSON.stringify(data));
  return no;
}
// 수료증 진위 확인 화면을 잰다
function measureVerify() {
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const card = document.querySelector('.card.verify'), button = card.querySelector('.btn');
  return { page: document.documentElement.dataset.page || '', text: card.textContent.replace(/\s+/g, ' '), card: box(card), button: box(button), buttonDisplay: getComputedStyle(button).display };
}
// 인쇄할 수료증(#printHost)을 잰다. 인쇄 흉내(print) 상태에서 부른다
function measurePrintedCert() {
  window.scrollTo(0, 0);
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const cert = document.querySelector('#printHost .cert'), style = getComputedStyle(cert);
  const mark = cert.querySelector('.watermark img'), seal = cert.querySelector('.issuer img');
  // 그림 상자가 원본과 다른 비율이어도 object-fit: contain이면 그림은 원본 비율로 그려진다
  const ratio = img => ({ shown: getComputedStyle(img).objectFit === 'contain' ? img.naturalWidth / img.naturalHeight : img.getBoundingClientRect().width / img.getBoundingClientRect().height, natural: img.naturalWidth / img.naturalHeight });
  return {
    shown: [...document.body.children].filter(el => getComputedStyle(el).display !== 'none').map(el => el.id || el.tagName.toLowerCase()),
    rootFont: getComputedStyle(document.documentElement).fontSize, bodyFont: getComputedStyle(document.body).fontSize,
    cert: box(cert), animation: style.animationName, opacity: style.opacity, transform: style.transform, shadow: style.boxShadow, gleam: getComputedStyle(cert, '::before').display,
    mark: box(mark), markRatio: ratio(mark), seal: box(seal), sealRatio: ratio(seal),
    // 수료증에 적힌 것(번호 · 제목 · 성명과 과정 · 본문 · 날짜 · 발급 기관)의 자리
    parts: ['.no', 'h4', '.who', 'p', '.date', '.issuer'].map(selector => box(cert.querySelector(selector))),
    qr: cert.querySelectorAll('.cert-qr, svg').length,
    issuer: cert.querySelector('.issuer').textContent.trim(),
    text: cert.textContent.replace(/\s+/g, ' ')
  };
}
const MM = 96 / 25.4;   // 화면 규칙에서 1mm = 96/25.4px
// PDF에서 만든 시각만 지운다 (같은 내용을 찍었다면 나머지는 한 글자도 다르지 않아야 한다)
const pdfBody = bytes => bytes.toString('latin1').replace(/\/(CreationDate|ModDate)\s*\(D:[^)]*\)/g, '');

// 한 역할로 들어가 화면들을 차례로 열고 공통 확인(넘침·잘림·틀·빈 칸·2분할·창)을 한다
async function walk(engine, screen, role, list, query) {
  const roleName = ROLE_NAMES[role];
  const { context, page, errors } = await enterDemo(engine, screen, role, query);
  try {
    for (const [name, go, kind, split] of list) {
      await go(page, screen);
      await settle(page);
      const where = `${roleName} ${name}`;
      const m = await page.evaluate(measure);
      checkScreen(m, screen, where);
      if (role === 'a' && name === '출석' && screen.size !== 'compact') checkScanPicker(await page.evaluate(measureScanPicker), where);
      const pair = typeof split === 'function' ? split(screen) : split;
      if (pair && screen.size !== 'compact') {
        const s = await page.evaluate(measureSplit);
        checkSplit(s, pair, where);
        if (kind === 'detail') assert.ok(s.current && s.paneText, `${where}: 고른 항목이 목록에 표시되고 상세 칸에 내용이 보여야 함`);
      }
      if (kind === 'sheet' || (kind === 'detail' && screen.size === 'compact')) {
        checkSheet(m, screen, where);
        await shoot(page, engine, screen, `${roleName}-${name}`);
        await page.locator('#sclose').click();
        await page.locator('.sheet').waitFor({ state: 'detached' });
        continue;
      }
      checkFrame(m, screen, role, where);
      if (screen.size !== 'compact') checkNoGap(m, where);
      await shoot(page, engine, screen, `${roleName}-${name}`);
      // 긴 화면은 끝까지 내려도 넘치지 않는지 한 번 더
      const scrolled = await page.evaluate(() => { const view = document.querySelector('main#view'); if (view.scrollHeight <= view.clientHeight + 2) return false; view.scrollTop = view.scrollHeight; return true; });
      if (scrolled) { await settle(page); checkScreen(await page.evaluate(measure), screen, `${where} (끝까지 내림)`); await page.evaluate(() => { document.querySelector('main#view').scrollTop = 0; }); }
    }
    assert.deepEqual(errors, [], '앱 오류');
  } finally { await context.close(); }
}

for (const engine of engines) {
  for (const screen of sizes) {
    const title = `${engine} ${screen.key} ${screen.label}`;
    const full = PLAN.some(([width, height]) => width === screen.width && height === screen.height) || screen.key === '600x960' || screen.key === '1920x1080';

    test(`${title}: 로그인 화면`, async () => {
      const { context, page, errors } = await open(engine, screen, 'demo=seed');
      try {
        await page.locator('#demoCard').waitFor();
        await page.waitForFunction(() => { const img = document.querySelector('.auth img.signature'); return img && img.complete && img.naturalWidth > 0; });
        await settle(page);
        const m = await page.evaluate(measure);
        checkScreen(m, screen, '로그인');
        const login = await page.evaluate(measureLogin);
        if (screen.size === 'expanded') {
          // 넓은 화면: 왼쪽 과정 소개 | 오른쪽 입력 양식 (계획(안) 4장). 둘을 묶어 가운데에 둔다
          assert.equal(login.layout, 'x', '넓은 화면의 로그인 화면은 두 칸');
          assert.ok(login.pair.w <= 1000 + 1, `로그인 화면 두 칸의 폭 ${login.pair.w} (최대 1000)`);
          near(login.pair.x + login.pair.w / 2, m.vw / 2, '로그인 화면의 두 칸은 가운데');
          leftOf(login.side, login.main, '과정 소개 | 입력 양식');
          assert.ok(login.logo.y >= login.side.y - 1 && login.logo.bottom <= login.intro.y + 1 && login.intro.right <= login.side.right + 1, '왼쪽 칸은 공식 시그니처 아래에 과정 소개');
          assert.ok(login.card.x >= login.main.x - 1 && login.card.right <= login.main.right + 1, '입력 양식 카드는 오른쪽 칸 안에');
          assert.ok(login.card.w >= 320 && login.card.w <= 520 + 1, `입력 양식 카드 폭 ${login.card.w} (320 이상 520 이하)`);
          assert.deepEqual(login.lectures, LECTURES.map(lecture => lecture.title), '과정 소개의 강의는 일정표(config.js)와 같아야 함');
        } else {
          assert.equal(login.layout, '', '좁은·중간 화면의 로그인 화면은 한 줄');
          assert.equal(login.intro, null, '좁은·중간 화면에는 과정 소개를 두지 않음 (휴대폰 화면은 그대로)');
          if (screen.size === 'compact') near(login.card.w, m.vw - 40, '로그인 카드 폭 (좁은 화면은 화면 폭)');
          else { assert.ok(login.card.w <= 520 + 1, `로그인 카드 폭 ${login.card.w} (최대 520)`); near(login.card.x + login.card.w / 2, m.vw / 2, '로그인 카드는 가운데'); }
        }
        near(login.signature.shown, login.signature.natural, '공식 시그니처의 가로세로 비율', 0.02);
        assert.ok(m.authChildren[0].y >= 0, '로그인 화면 맨 위(공식 시그니처)가 잘리지 않아야 함');
        await shoot(page, engine, screen, '로그인');
        // 로그인 화면에서 여는 문서 창: 표가 창 밖으로 나가지 않아야 한다
        for (const [button, name] of [['#pvBtn', '개인정보 처리방침 창'], ['#tmBtn', '이용약관 창'], ['#pmBtn', '접근권한 안내 창']]) {
          await page.locator(button).click();
          await page.locator('.sheet').waitFor();
          await settle(page);
          const sheet = await page.evaluate(measure);
          checkScreen(sheet, screen, name);
          checkSheet(sheet, screen, name);
          await shoot(page, engine, screen, name);
          await page.locator('#sclose').click();
          await page.locator('.sheet').waitFor({ state: 'detached' });
        }
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    });

    test(`${title}: 처리방침·약관 문서`, async () => {
      const { context, page, errors } = await openDocument(engine, screen);
      try {
        const marked = name => page.waitForFunction(expected => { const on = document.querySelectorAll('#toc a[aria-current]'); return on.length === 1 && on[0].textContent.trim().replace(/\s+/g, ' ') === expected; }, name);
        for (const file of ['privacy.html', 'terms.html']) {
          const response = await page.goto(`${origin}/${file}`, { waitUntil: 'load' });
          assert.equal(response.status(), 200);
          await page.locator('#doc h1').first().waitFor();
          await page.locator('#toc a').first().waitFor({ state: 'attached' });
          const d = await page.evaluate(measureDocument);
          assert.ok(d.overflowX <= 0, `${file}: 문서가 가로로 ${d.overflowX}px 넘침`);
          assert.deepEqual(d.outside, [], `${file}: 화면 밖으로 나간 내용`);
          assert.ok(d.text.w <= d.readMax + 1, `${file}: 읽는 폭 ${d.text.w}px (최대 ${d.readMax}px)`);
          for (const table of d.tables) assert.ok(table.w <= d.text.w + 1 && table.x >= d.text.x - 1, `${file}: 표 폭 ${table.w}px 이 본문 폭 ${d.text.w}px 안에 있어야 함`);
          // 목차는 본문의 조 제목으로 만든다: 항목과 순서가 같고, 조마다 가는 곳이 다르다
          assert.ok(d.heads.length >= 5, `${file}: 조 제목 ${d.heads.length}개`);
          assert.deepEqual(d.links, d.heads, `${file}: 목차 항목은 본문의 조 제목과 같아야 함`);
          assert.deepEqual(d.targets, d.ids, `${file}: 목차 항목이 가리키는 곳`);
          assert.equal(new Set(d.ids).size, d.ids.length, `${file}: 조마다 다른 번호표`);
          if (shots) { const dir = resolve(shots, engine, screen.key); await mkdir(dir, { recursive: true }); await page.screenshot({ path: resolve(dir, `문서-${file.replace('.html', '')}.png`), fullPage: true }); }
          if (screen.size !== 'expanded') {
            // 좁은·중간 화면: 목차 없이 본문만 가운데 (1.9.0과 같은 자리)
            assert.equal(d.toc, null, `${file}: 좁은·중간 화면에는 목차를 두지 않음`);
            near(d.text.x + d.text.w / 2, d.vw / 2, `${file}: 본문은 가운데`);
            assert.ok(d.text.x >= d.gutter - 1, `${file}: 왼쪽 여백 ${d.text.x}px (${d.gutter}px 이상)`);
          } else {
            // 넓은 화면: 왼쪽 목차 | 본문. 둘을 묶어 가운데에 둔다 (계획(안) 4장)
            assert.ok(d.toc, `${file}: 넓은 화면에는 왼쪽 목차가 보여야 함`);
            leftOf(d.toc, d.text, `${file}: 목차 | 본문`);
            near(d.toc.y, d.text.y, `${file}: 목차와 본문의 위쪽 끝선`);
            near(d.toc.w, d.menuWidth, `${file}: 목차 폭`);
            near((d.toc.x + d.text.right) / 2, d.vw / 2, `${file}: 목차와 본문을 묶어 가운데`);
            assert.ok(d.toc.x >= d.gutter - 1, `${file}: 왼쪽 여백 ${d.toc.x}px (${d.gutter}px 이상)`);
            assert.ok(d.toc.bottom <= d.vh, `${file}: 목차가 한 화면 안에 있어야 함 (아래 ${d.toc.bottom})`);
            assert.equal(d.tocPosition, 'sticky', `${file}: 목차는 본문을 밀어도 자리에 남아야 함`);
            assert.ok(d.linkHeights.every(height => height >= 44), `${file}: 목차 항목 높이 ${Math.min(...d.linkHeights)}px (44px 이상)`);
            assert.deepEqual(d.current, [d.heads[0]], `${file}: 처음에는 첫 조에 표시`);
            // 목차에서 셋째 조를 누르면 그 조가 보이고 표시가 옮겨 간다 (짧은 문서는 그 조가 맨 위까지 올라오지 못해도 누른 조에 표시)
            await page.locator('#toc a').nth(2).click();
            await marked(d.heads[2]);
            const jumped = await page.evaluate(() => { const top = document.querySelectorAll('#doc h2')[2].getBoundingClientRect().top; return { top, vh: window.innerHeight, hash: location.hash, toc: document.getElementById('toc').getBoundingClientRect().top }; });
            assert.ok(jumped.top >= 0 && jumped.top < jumped.vh - 40, `${file}: 누른 조의 제목이 화면에 보여야 함 (위에서 ${jumped.top}px)`);
            assert.equal(jumped.hash, d.ids[2], `${file}: 누른 조가 주소에 남아야 함`);
            near(jumped.toc, 24, `${file}: 본문이 움직여도 목차는 자리에 남아야 함`);
            if (file === 'privacy.html') {
              // 긴 문서: 손으로 밀면 읽는 조에 표시가 따라온다 (누른 직후 0.8초 동안은 누른 조에 표시를 둔다)
              assert.ok(jumped.top <= 96, `${file}: 누른 조의 제목은 화면 위쪽에 와야 함 (위에서 ${jumped.top}px)`);
              await page.waitForTimeout(900);
              await page.evaluate(() => { const second = document.querySelectorAll('#doc h2')[1]; window.scrollTo(0, window.pageYOffset + second.getBoundingClientRect().top - 40); });
              await marked(d.heads[1]);
              await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
              await marked(d.heads[d.heads.length - 1]);
              near(await page.evaluate(() => document.getElementById('toc').getBoundingClientRect().top), 24, `${file}: 끝까지 밀어도 목차는 자리에 남아야 함`);
              await page.evaluate(() => window.scrollTo(0, 0));
              await marked(d.heads[0]);
            }
          }
          // 인쇄: 목차와 아래쪽 이동 링크 없이 본문만 나온다 (앱 화면의 인쇄 규칙은 수료증만 찍는다. 문서 화면에는 그 규칙이 닿지 않아야 한다)
          await page.emulateMedia({ media: 'print' });
          const printed = await page.evaluate(() => { const text = document.getElementById('doc'), b = text.getBoundingClientRect(); return { toc: getComputedStyle(document.getElementById('toc')).display, links: getComputedStyle(document.querySelector('body > p')).display, text: getComputedStyle(text).display, w: b.width, h: b.height }; });
          await page.emulateMedia({ media: null });
          assert.equal(printed.toc, 'none', `${file}: 인쇄에는 목차를 넣지 않음`);
          assert.equal(printed.links, 'none', `${file}: 인쇄에는 아래쪽 이동 링크를 넣지 않음`);
          assert.ok(printed.text !== 'none' && printed.w > 200 && printed.h > 200, `${file}: 인쇄에 본문이 나와야 함 (${printed.w}x${printed.h})`);
        }
        assert.deepEqual(errors, [], '문서 오류');
      } finally { await context.close(); }
    });

    for (const role of full ? ['p', 'a', 'j'] : ['p']) {
      test(`${title}: ${ROLE_NAMES[role]} 화면`, () => walk(engine, screen, role, full ? SCREENS[role] : SCREENS[role].slice(0, 1)));
    }

    if (!full) continue;
    test(`${title}: 보류 중인 심화과정 화면 (개발용 스위치로 켬)`, async () => {
      for (const role of ['p', 'a']) await walk(engine, screen, role, HELD_SCREENS[role], HELD);
    });
    test(`${title}: 수강 신청 양식 3단계`, async () => {
      const { context, page, errors } = await open(engine, screen, 'demo=1');
      try {
        const reach = async (selector, where) => {
          await page.locator(selector).scrollIntoViewIfNeeded();
          const b = await page.locator(selector).boundingBox();
          assert.ok(b && b.x >= 0 && b.x + b.width <= screen.width + 1 && b.y >= 0 && b.y + b.height <= screen.height + 1, `${where}: '${selector}' 단추가 화면 안에 들어와야 함`);
          assert.ok(b.height >= 44, `${where}: '${selector}' 높이 ${b.height} (44 이상)`);
        };
        const step = async where => { await settle(page); checkScreen(await page.evaluate(measure), screen, where); await shoot(page, engine, screen, where); };
        const signUp = async email => {
          if (!await page.locator('#aPw2').count()) await page.locator('#swBtn').click();   // 로그인 ↔ 회원가입 전환
          await page.locator('#aPw2').waitFor();
          await page.locator('#aEmail').fill(email);
          await page.locator('#aPw').fill('LocalScreenFixture-132');
          await page.locator('#aPw2').fill('LocalScreenFixture-132');
        };
        // 체험 모드에서는 첫 계정이 운영진이 되므로, 운영진 계정을 먼저 만들고 나온 뒤 참가자로 가입한다
        await signUp('operator@example.invalid'); // 예약된 가상 주소(.invalid) dept-check: ignore
        await page.locator('#aBtn').click();
        await page.locator('[data-console-out]').click();
        await page.locator('#cok').click();
        await page.locator('#authForm').waitFor();
        await signUp(`applicant-${screen.key}@example.invalid`);
        await step('회원가입');
        await reach('#aBtn', '회원가입');
        await page.locator('#aBtn').click();
        await page.locator('#oName').waitFor();
        await step('신청 1단계');
        const first = await page.evaluate(measureFields, ['oName', 'oBirth', 'oPhone']);
        checkFieldPair(first, 'oName', 'oBirth', screen, '신청 1단계');
        above(first.oName, first.oPhone, '신청 1단계: 휴대폰 번호는 이름 아래');
        near(first.oPhone.x, first.form.x, '신청 1단계: 휴대폰 번호 입력란의 왼쪽 끝');
        await page.locator('#oName').fill('가상 신청자');
        await page.locator('#oBirth').selectOption({ index: 5 });
        await reach('#oNext', '신청 1단계');
        await page.locator('#oNext').click();
        await page.locator('#oRegion').waitFor();
        await page.locator('#oRegion').selectOption({ index: 1 });
        await page.locator('#oOrgR').selectOption({ index: 1 });
        await page.locator('#oOrgC').waitFor();
        await page.locator('#oOrgC').selectOption({ index: 1 });
        await page.locator('#oType').selectOption('자문위원');
        await page.locator('#oTerm').waitFor();
        await step('신청 2단계');
        const second = await page.evaluate(measureFields, ['oRegion', 'oOrgR', 'oOrgC', 'oType', 'oTerm', 'oMemNo', 'oOrg']);
        checkFieldPair(second, 'oRegion', 'oOrgR', screen, '신청 2단계');
        checkFieldPair(second, 'oOrgC', 'oType', screen, '신청 2단계');
        // 자문위원 기수 | 위촉 번호는 어느 화면에서나 나란히 (넓은 화면에서는 위 입력란들과 칸을 맞춘다)
        near(second.oTerm.y, second.oMemNo.y, '신청 2단계: 자문위원 기수와 위촉 번호는 같은 줄', screen.size === 'expanded' ? 1 : 4); leftOf(second.oTerm, second.oMemNo, '신청 2단계: 자문위원 기수 | 위촉 번호');
        if (screen.size === 'expanded') { near(second.oTerm.x, second.oRegion.x, '신청 2단계: 자문위원 기수는 왼쪽 칸'); near(second.oMemNo.x, second.oOrgR.x, '신청 2단계: 위촉 번호는 오른쪽 칸'); }
        above(second.oMemNo, second.oOrg, '신청 2단계: 소속은 자문위원 입력란 아래');
        await reach('#oNext', '신청 2단계');
        await page.locator('#oNext').click();
        await page.locator('#oAll').waitFor();
        await page.locator('details.legal-d summary').first().click();
        await step('신청 3단계');
        await reach('#oNext', '신청 3단계');
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    });
  }

  // 로그인 화면: 과정 소개는 넓은 화면에서만 붙는다. 단계가 바뀌어 화면을 다시 그려도 쓰던 내용과 초점이 남아야 한다
  test(`${engine}: 로그인 화면은 단계가 바뀌어도 쓰던 내용이 남는다`, async () => {
    const { context, page, errors } = await open(engine, { width: 820, height: 1180 }, 'demo=1');
    try {
      await page.locator('#authForm').waitFor();
      await page.locator('#swBtn').click();   // 회원가입 양식으로
      await page.locator('#aPw2').waitFor();
      await page.locator('#aPw').fill('LocalScreenFixture-132');
      await page.locator('#aPw2').fill('LocalScreenFixture-132');
      await page.locator('#aEmail').fill('typed@example.invalid'); // 예약된 가상 주소(.invalid) dept-check: ignore
      await page.evaluate(() => { window.__sameDocument = true; });
      for (const [width, height, size] of [[1180, 820, 'expanded'], [390, 844, 'compact'], [1440, 900, 'expanded'], [744, 1133, 'medium']]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(expected => document.documentElement.dataset.size === expected && document.querySelector('.auth').dataset.layout === (expected === 'expanded' ? 'x' : ''), size);
        await settle(page);
        const where = `${width}x${height}로 바꾼 뒤 로그인 화면`;
        checkScreen(await page.evaluate(measure), { width, height, size }, where);
        const login = await page.evaluate(measureLogin);
        assert.equal(login.intro !== null, size === 'expanded', `${where}: 과정 소개는 넓은 화면에서만`);
        if (size === 'expanded') leftOf(login.side, login.main, `${where}: 과정 소개 | 입력 양식`);
        assert.equal(await page.locator('#aEmail').inputValue(), 'typed@example.invalid', `${where}: 쓰던 이메일`); // dept-check: ignore
        assert.equal(await page.locator('#aPw2').inputValue(), 'LocalScreenFixture-132', `${where}: 회원가입 양식과 쓰던 비밀번호 확인`);
        assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'aEmail', `${where}: 초점`);
        assert.equal(await page.evaluate(() => window.__sameDocument), true, `${where}: 다시 불러오지 않아야 함`);
      }
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 수료증 진위 확인 화면(누리집, 주소의 verify=번호): 화면 단계마다 가운데 카드. 인쇄하면 단추 없이 확인 결과 카드만 나온다 (계획(안) 4장)
  test(`${engine}: 수료증 진위 확인 화면은 가운데 카드로 보이고 확인 결과만 인쇄된다`, async () => {
    for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const { context, page, errors } = await enterDemo(engine, screen, 'p');
      try {
        const no = await page.evaluate(makeGraduate, [PASS_COUNT, MASKED_NAME]);
        // [주소에 적는 번호, 결과, 보여야 하는 말]: 발급 대장에 있는 번호 · 없는 번호 · 형식이 틀린 번호
        for (const [number, kind, message] of [[no, 'ok', '발급 기록이 있어요'], ['BS27-ZZZZZZ', 'bad', '발급 기록이 없어요'], ['1234', 'bad', '번호 형식이 맞지 않아요']]) {
          const where = `${screen.key} 진위 확인 (${message})`;
          await page.goto(`${origin}/?demo=seed&lang=ko&verify=${encodeURIComponent(number)}`, { waitUntil: 'domcontentloaded' });
          await page.locator(`.card.verify.${kind}`).waitFor();
          await settle(page);
          const m = await page.evaluate(measure);
          checkScreen(m, screen, where);
          const v = await page.evaluate(measureVerify);
          assert.equal(v.page, 'verify', `${where}: <html data-page="verify"> 표시 (인쇄 규칙이 이 화면을 알아본다)`);
          assert.ok(v.text.includes(message) && v.text.includes(number), `${where}: 확인 결과와 번호가 보여야 함 (${v.text})`);
          if (kind === 'ok') assert.ok(v.text.includes(MASKED_NAME) && !v.text.includes('시연 참가자'), `${where}: 이름은 가린 채로만 보여야 함`);
          near(v.card.x + v.card.w / 2, m.vw / 2, `${where}: 카드는 가운데`);
          if (screen.size === 'compact') near(v.card.w, m.vw - 40, `${where}: 좁은 화면의 카드 폭`);
          else assert.ok(v.card.w <= 520 + 1, `${where}: 카드 폭 ${v.card.w} (최대 520)`);
          assert.ok(v.card.y >= 0 && v.card.bottom <= m.vh + 1, `${where}: 카드가 한 화면에 다 보여야 함`);
          assert.ok(v.button.h >= 44, `${where}: '앱으로 가기' 높이 ${v.button.h} (44 이상)`);
          await shoot(page, engine, screen, `진위 확인-${kind}-${number.length}`);
          // 인쇄 흉내: 확인 결과 카드만, 단추 없이, 종이 폭 안에서 가운데
          await page.emulateMedia({ media: 'print' });
          const printed = await page.evaluate(measureVerify);
          await page.emulateMedia({ media: null });
          assert.equal(printed.buttonDisplay, 'none', `${where}: 인쇄에는 단추를 넣지 않음`);
          assert.ok(printed.card.w > 200 && printed.card.h > 100, `${where}: 인쇄에 확인 결과 카드가 나와야 함 (${printed.card.w}x${printed.card.h})`);
          assert.ok(printed.card.w <= 130 * MM + 1, `${where}: 인쇄한 카드 폭 ${printed.card.w}px (130mm 이하)`);
          near(printed.card.x + printed.card.w / 2, m.vw / 2, `${where}: 인쇄한 카드는 가운데`);
          assert.ok(printed.text.includes(message) && printed.text.includes(number), `${where}: 인쇄에도 확인 결과와 번호가 있어야 함`);
        }
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  // 수료증 인쇄 (계획(안) 5장 '수료증 발급', 총괄 지시 2026. 12. 16.): 화면 보기와 인쇄를 나눈다. 인쇄는 실제 상장 크기(A4 세로 210×297mm) 한 장이고,
  // 화면 폭·큰 글씨·움직임 설정과 무관하게 같은 결과여야 한다. 진위 확인 QR은 넣지 않는다. 실제 상장 용지에 찍어 보는 일은 사람이 확인한다 (docs/RESPONSIVE.ko.md).
  test(`${engine}: 수료증 인쇄는 실제 상장 크기(A4 세로) 한 장이고 화면 폭과 무관하게 같은 결과다`, async () => {
    const lastDay = LECTURES.map(lecture => lecture.date).sort().pop();
    const ended = Date.parse(`${lastDay}T23:00:00+09:00`);   // 과정 마지막 날 밤: 수료증이 발급된 뒤
    const PARTS = ['번호', '제목', '성명·과정', '본문', '날짜', '발급 기관'];
    const pdfs = [];
    // [폭, 높이, 큰 글씨 설정, 움직임 허용]
    for (const [width, height, large, motion] of [[390, 844, false, false], [820, 1180, true, false], [1440, 900, false, true]]) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const where = `${screen.key} 수료증 인쇄${large ? ' (큰 글씨)' : ''}${motion ? ' (움직임 허용)' : ''}`;
      const { context, page, errors } = await enterDemo(engine, screen, 'p');
      try {
        if (motion) await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.evaluate(makeGraduate, [PASS_COUNT, MASKED_NAME]);
        await reopen(page);
        // 시계를 과정이 끝난 뒤로 옮기고, 인쇄 창은 열지 않고 부른 횟수만 센다
        await page.evaluate(now => { Date.now = () => now; window.print = () => { window.__printed = (window.__printed || 0) + 1; }; }, ended);
        await tab(page, 'me');
        if (large) { await page.locator('#lgT').check({ force: true }); await page.waitForFunction(() => document.documentElement.classList.contains('large')); }
        await page.locator('#printBtn').click();
        await page.waitForFunction(() => window.__printed === 1);

        await page.emulateMedia({ media: 'print' });
        const c = await page.evaluate(measurePrintedCert);
        await page.emulateMedia({ media: null });
        assert.deepEqual(c.shown, ['printHost'], `${where}: 인쇄에는 수료증만 나와야 함`);
        assert.equal(c.rootFont, '16px', `${where}: 인쇄의 기준 글자 크기는 설정과 무관하게 16px`);
        assert.equal(c.bodyFont, '16px', `${where}: 인쇄의 본문 글자 크기는 설정과 무관하게 16px`);
        assert.equal(c.animation, 'none', `${where}: 인쇄할 수료증은 움직이지 않아야 함`);
        assert.equal(c.opacity, '1', `${where}: 인쇄할 수료증은 흐리지 않아야 함`);
        assert.equal(c.transform, 'none', `${where}: 인쇄할 수료증은 밀려 있지 않아야 함`);
        assert.equal(c.gleam, 'none', `${where}: 화면용 반짝임은 찍지 않음`);
        // 실제 상장 크기: A4 세로 한 장(210×297mm)을 가득 채운다 (종이 여백 0)
        near(c.cert.w, 210 * MM, `${where}: 수료증 폭 (210mm)`); near(c.cert.h, 297 * MM, `${where}: 수료증 높이 (297mm)`);
        near(c.cert.x, 0, `${where}: 수료증은 종이 왼쪽 끝에서 시작`); near(c.cert.y, 0, `${where}: 수료증은 종이 위쪽 끝에서 시작`);
        // 테두리 두 줄은 종이 끝에서 13mm 안쪽까지 그린다. 적힌 것은 모두 그 안쪽에, 위에서 아래로 겹치지 않게 있어야 한다
        assert.match(c.shadow, /inset/, `${where}: 테두리 두 줄(안쪽 그림자)이 있어야 함`);
        const edge = 13 * MM;
        c.parts.forEach((part, index) => {
          assert.ok(part.w > 0 && part.h > 0, `${where}: 수료증의 ${PARTS[index]}이(가) 보여야 함`);
          assert.ok(part.x >= edge - 1 && part.right <= c.cert.w - edge + 1 && part.y >= edge - 1 && part.bottom <= c.cert.h - edge + 1, `${where}: 수료증의 ${PARTS[index]}은(는) 테두리 안쪽에 있어야 함 (${Math.round(part.x)},${Math.round(part.y)} ~ ${Math.round(part.right)},${Math.round(part.bottom)})`);
          if (index) assert.ok(part.y >= c.parts[index - 1].bottom - 1, `${where}: 수료증의 ${PARTS[index]}이(가) ${PARTS[index - 1]}과(와) 겹침`);
        });
        // 공식 심벌(바탕·발급 기관): 수료증 안에, 원본 비율 그대로
        assert.ok(c.mark.x >= c.cert.x && c.mark.right <= c.cert.right && c.mark.y >= c.cert.y && c.mark.bottom <= c.cert.bottom, `${where}: 바탕 심벌이 수료증 안에 있어야 함 (심벌 ${c.mark.y}~${c.mark.bottom} · 수료증 ${c.cert.y}~${c.cert.bottom})`);
        near(c.markRatio.shown, c.markRatio.natural, `${where}: 바탕 심벌의 가로세로 비율`, 0.02);
        near(c.sealRatio.shown, c.sealRatio.natural, `${where}: 발급 기관 심벌의 가로세로 비율`, 0.02);
        near(c.seal.w, 18 * MM, `${where}: 발급 기관 심벌 상자 폭 (18mm)`);
        // 발급 기관은 공식 명칭, 진위 확인 QR은 없음
        assert.equal(c.issuer, APP.certIssuer, `${where}: 발급 기관 명칭`);
        assert.equal(c.qr, 0, `${where}: 수료증에 QR을 넣지 않음`);
        assert.ok(c.text.includes('수료증') && c.text.includes('시연 참가자'), `${where}: 수료증에 이름이 있어야 함`);

        // 같은 종이: A4 한 쪽, 화면 폭이 달라도 한 글자도 다르지 않은 PDF (PDF 만들기는 Chromium만 된다)
        if (engine === 'chromium') {
          const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
          const body = pdfBody(pdf), paper = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(body);
          assert.ok(paper, `${where}: PDF의 종이 크기를 읽지 못함`);
          near(Number(paper[1]), 595.28, `${where}: 종이 폭 (A4 210mm = 595.28pt)`); near(Number(paper[2]), 841.89, `${where}: 종이 높이 (A4 297mm = 841.89pt)`);
          assert.equal((body.match(/\/Type\s*\/Page\b(?!s)/g) || []).length, 1, `${where}: 한 쪽에 들어가야 함`);
          pdfs.push([where, body]);
        }
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
    for (const [where, body] of pdfs.slice(1)) assert.ok(body === pdfs[0][1], `${where}: 인쇄 결과가 ${pdfs[0][0]}과 달라짐 (길이 ${body.length} · ${pdfs[0][1].length})`);
  });

  // 회전·창 나누기: 단계가 바뀌어도 다시 불러오지 않고, 쓰던 글과 보던 화면이 그대로여야 한다
  test(`${engine}: 회전과 창 크기 변경에도 상태가 남는다`, async () => {
    const start = { width: 820, height: 1180, key: '820x1180', size: 'medium' };
    const { context, page, errors } = await enterDemo(engine, start, 'p');
    try {
      await tab(page, 'ai');
      await page.locator('#helpText').fill('회전해도 남아야 하는 글');
      await page.evaluate(() => { window.__sameDocument = true; });
      const turns = [[1180, 820, 'expanded'], [375, 667, 'compact'], [744, 1133, 'medium'], [1440, 900, 'expanded'], [390, 844, 'compact']];
      for (const [width, height, size] of turns) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(expected => document.documentElement.dataset.size === expected, size);
        await settle(page);
        const where = `${width}x${height}로 바꾼 뒤`;
        const m = await page.evaluate(measure);
        const screen = { width, height, size };
        checkScreen(m, screen, where);
        checkFrame(m, screen, 'p', where);
        assert.equal(m.menu.find(item => item.current).name, '소식', `${where}: 보던 화면`);
        assert.equal(await page.locator('#helpText').inputValue(), '회전해도 남아야 하는 글', `${where}: 쓰던 글`);
        assert.equal(await page.evaluate(() => window.__sameDocument), true, `${where}: 다시 불러오지 않아야 함`);
      }
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 목록·상세 2분할 (계획(안) 4장·6장): 고른 항목이 주소에 남고, 단계가 바뀌면 보던 상세를 이어서 보여 준다
  test(`${engine}: 2분할에서 고른 항목은 주소에 남고 단계가 바뀌어도 이어서 보인다 (참가자)`, async () => {
    const { context, page, errors } = await enterDemo(engine, { width: 1180, height: 820 }, 'p');
    try {
      const resize = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForFunction(expected => document.documentElement.dataset.size === expected, sizeClass(width)); await settle(page); };
      const second = LECTURES[1].title, today = LECTURES[2].title;   // 시연 시각은 3강 진행일
      await tab(page, 'sched');
      let s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '넓은 화면 과정');
      assert.ok(s.paneText.includes(today), '고르기 전에는 오늘 강의가 상세 칸에 보여야 함');
      assert.equal(s.hash, '#sched', '고르기 전 주소');
      await page.locator('main [data-lec="2"]').click();
      await page.waitForFunction(() => location.hash === '#sched/2');
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '2강을 고른 뒤');
      assert.ok(s.paneText.includes(second) && s.current.includes(second), '고른 강의가 목록 표시와 상세 칸에 보여야 함');
      assert.equal(s.focus, 'detailPane', '고르면 초점이 상세 칸으로 가야 함');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.lec), '2', 'Esc를 누르면 목록의 고른 항목으로 돌아가야 함');

      await resize(390, 844);
      await page.locator('.sheet').waitFor();
      s = await page.evaluate(measureSplit);
      assert.equal(s.split, false, '좁은 화면에는 2분할이 없어야 함');
      assert.ok(s.sheet.includes(second), '좁은 화면에서는 보던 강의가 창으로 이어져야 함');
      assert.equal(s.hash, '#sched/2', '좁은 화면에서도 주소가 그대로여야 함');

      await resize(744, 1133);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '중간 화면으로 바꾼 뒤');
      assert.ok(s.paneText.includes(second), '중간 화면에서는 보던 강의가 상세 칸으로 이어져야 함');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('main#view[data-view="sched"] #detailPane').waitFor();
      s = await page.evaluate(measureSplit);
      assert.ok(s.paneText.includes(second), '새로 고쳐도 주소에 적힌 강의가 보여야 함');
      assert.equal(s.hash, '#sched/2', '새로 고친 뒤 주소');

      await resize(390, 844);
      await page.locator('#sclose').click();
      await page.locator('.sheet').waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => location.hash), '#sched', '창을 닫으면 주소에서 항목이 빠져야 함');
      await resize(1180, 820);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '창을 닫고 넓힌 뒤');
      assert.ok(s.paneText.includes(today), '창을 닫은 뒤에는 다시 오늘 강의가 보여야 함');

      // 소식: 공지 목록 | 공지 내용. 누르면 읽음으로 바뀐다.
      await tab(page, 'ai');
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'notice', '넓은 화면 소식');
      assert.equal(s.current, '', '공지는 누르기 전에는 고른 것이 없어야 함 (읽음 처리와 맞물림)');
      const notice = page.locator('main [data-notice]').last();
      const noticeId = await notice.getAttribute('data-notice'), noticeTitle = (await notice.locator('.k').textContent()).trim();
      await notice.click();
      await page.waitForFunction(id => location.hash === '#ai/' + id, noticeId);
      await page.locator(`main [data-notice="${noticeId}"] .unread`).waitFor({ state: 'detached' });
      s = await page.evaluate(measureSplit);
      assert.ok(s.paneText.includes(noticeTitle) && s.current.includes(noticeTitle), '고른 공지가 상세 칸에 보여야 함');
      await resize(375, 667);
      await page.locator('.sheet').waitFor();
      assert.ok((await page.evaluate(measureSplit)).sheet.includes(noticeTitle), '좁은 화면에서는 보던 공지가 창으로 이어져야 함');
      await resize(820, 1180);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'notice', '다시 중간 화면');
      assert.ok(s.paneText.includes(noticeTitle), '중간 화면에서는 보던 공지가 상세 칸으로 이어져야 함');
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  test(`${engine}: 2분할에서 고른 항목은 주소에 남고 단계가 바뀌어도 이어서 보인다 (운영진)`, async () => {
    const { context, page, errors } = await enterDemo(engine, { width: 1180, height: 820 }, 'a');
    try {
      const resize = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForFunction(expected => document.documentElement.dataset.size === expected, sizeClass(width)); await settle(page); };
      await tab(page, 'people');
      await page.locator('[data-psub="list"]').click();
      let s = await page.evaluate(measureSplit);
      checkSplit(s, 'user', '넓은 화면 참가자');
      assert.equal(s.current, '', '참가자는 누르기 전에는 상세를 보여 주지 않아야 함');
      // 넓은 화면은 표: 머리글과 이름 열이 고정되고, 머리글을 누르면 정렬된다
      const table = await page.evaluate(() => {
        const wrap = document.querySelector('.sticky-table'), head = wrap.querySelector('thead th'), name = wrap.querySelector('tbody th');
        return { rows: wrap.querySelectorAll('tbody tr').length, head: getComputedStyle(head).position, name: getComputedStyle(name).position, scrollsY: wrap.scrollHeight > wrap.clientHeight, bottom: wrap.getBoundingClientRect().bottom, viewBottom: document.querySelector('main#view').getBoundingClientRect().bottom };
      });
      assert.ok(table.rows > 10, '참가자 표의 줄');
      assert.equal(table.head, 'sticky', '표 머리글 고정'); assert.equal(table.name, 'sticky', '표 이름 열 고정');
      assert.ok(table.scrollsY && table.bottom <= table.viewBottom + 1, '표는 화면 높이 안에서 밀려야 함 (머리글이 늘 보임)');
      const column = () => page.locator('tbody#pList tr td:last-child').evaluateAll(cells => cells.map(cell => parseInt(cell.textContent, 10)));
      const names = () => page.locator('tbody#pList [data-user]').evaluateAll(cells => cells.map(cell => cell.textContent.trim()));
      const byName = await names();
      assert.deepEqual(byName, [...byName].sort((a, b) => a.localeCompare(b, 'ko')), '기본은 이름순');
      await page.locator('[data-sort="att"]').click();
      let values = await column();
      assert.deepEqual(values, [...values].sort((a, b) => a - b), '출석 오름차순');
      assert.equal(await page.locator('th[aria-sort="ascending"]').count(), 1, '정렬 방향 표시');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.sort), 'att', '정렬한 뒤에도 초점은 머리글 단추에');
      await page.locator('[data-sort="att"]').click();
      values = await column();
      assert.deepEqual(values, [...values].sort((a, b) => b - a), '출석 내림차순');
      await page.locator('[data-sort="att"]').click();
      assert.deepEqual(await names(), byName, '세 번째에는 이름순으로 돌아옴');

      const row = page.locator('tbody#pList tr').nth(2);
      const uid = await row.locator('[data-user]').getAttribute('data-user'), name = (await row.locator('[data-user]').textContent()).trim();
      await row.locator('td').nth(1).click();   // 줄 어디를 눌러도 고른다
      await page.waitForFunction(id => location.hash === '#people:list/' + id, uid);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'user', '참가자를 고른 뒤');
      assert.ok(s.paneText.includes(name) && s.current.includes(name), '고른 참가자가 상세 칸에 보여야 함');
      // 상세 칸에서도 수동 출결이 된다
      const last = page.locator('#detailPane [data-man="5"]');
      assert.equal(await last.getAttribute('aria-pressed'), 'false');
      await last.click();
      await page.locator('#detailPane [data-man="5"][aria-pressed="true"]').waitFor();
      await page.locator('#detailPane [data-man="5"][aria-pressed="true"]').click();
      await page.locator('#detailPane [data-man="5"][aria-pressed="false"]').waitFor();

      await resize(390, 844);
      await page.locator('.sheet').waitFor();
      s = await page.evaluate(measureSplit);
      assert.equal(s.split, false, '좁은 화면에는 2분할이 없어야 함');
      assert.ok(s.sheet.includes(name), '좁은 화면에서는 보던 참가자가 창으로 이어져야 함');
      await resize(744, 1133);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'user', '중간 화면 참가자');
      assert.ok(s.paneText.includes(name) && s.current.includes(name), '중간 화면에서는 보던 참가자가 상세 칸으로 이어져야 함');
      assert.equal(await page.locator('.sticky-table').count(), 0, '중간 화면은 표가 아니라 카드 목록');

      // 소통: 답변을 쓰다가 단계가 바뀌어도 쓰던 글이 남는다
      await resize(1180, 820);
      await tab(page, 'noti');
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'q', '넓은 화면 소통');
      assert.ok(s.current && s.paneText.includes('답변'), '고르지 않아도 맨 위 문의가 상세 칸에 보여야 함');
      await page.locator('#detailPane textarea').fill('단계가 바뀌어도 남는 답변');
      await resize(390, 844);
      assert.equal(await page.locator('main article textarea').first().inputValue(), '단계가 바뀌어도 남는 답변', '좁은 화면에서 쓰던 답변');
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'TEXTAREA', '쓰던 칸에 초점이 남아야 함');
      await resize(820, 1180);
      assert.equal(await page.locator('#detailPane textarea').inputValue(), '단계가 바뀌어도 남는 답변', '중간 화면에서 쓰던 답변');
      await page.locator('[data-help-filter="answered"]').click();
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'q', '답변 완료 목록');
      assert.ok(s.paneText.includes('운영진 답변'), '답변 완료 문의는 답변과 함께 보여야 함');
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 알림 (계획(안) 5장): 알림함의 알림 유형 전부가 3개 화면 단계에서 해당 항목으로 열린다
  test(`${engine}: 알림은 화면 단계마다 맞는 자리로 열린다`, async () => {
    for (const [width, height] of [[390, 844], [744, 1133], [1180, 820]]) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const { context, page, errors } = await enterDemo(engine, screen, 'p', HELD);
      try {
        // 시연 자료에 없는 알림 유형(문의 답변, 심화 결과)을 이 브라우저의 시연 저장소에 더한 뒤 다시 연다
        await page.evaluate(() => {
          const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), me = data.me.uid, now = Date.now();
          data.questions.push({ id: 'screen_q1', uid: me, text: '화면 시험용 문의', status: 'answered', answer: '화면 시험용 답변', answeredBy: 'demo_admin', at: now - 7_200_000, answeredAt: now - 3_600_000 });
          data.deepApps[me] = { uid: me, essay: '화면 시험용 지원서', theme: '기타', arrival: '아직 모름', status: 'selected', at: now - 86_400_000, decidedAt: now - 1_800_000 };
          localStorage.setItem(key, JSON.stringify(data));
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('nav.tabs [data-tab]').first().waitFor();
        const bell = async type => {
          await page.locator('#bellBtn').click();
          const item = page.locator('#sbg [data-inbox-index]').filter({ hasText: new RegExp(`^${type} ·`) }).first();
          await item.waitFor();
          return item;
        };
        const where = `${screen.key} 알림`;

        // ① 공지: 좁은 화면은 상세 창, 중간·넓은 화면은 알림함의 오른쪽 칸
        let item = await bell('공지');
        const title = (await item.locator('strong').textContent()).trim();
        await item.click();
        if (screen.size === 'compact') {
          await page.locator('#sbg [data-inbox-index]').first().waitFor({ state: 'detached' });
          assert.ok((await page.locator('.sheet').textContent()).includes(title), `${where}: 공지는 상세 창으로 열려야 함`);
        } else {
          await page.locator('#inboxPane h2').waitFor();
          assert.ok((await page.locator('#inboxPane').textContent()).includes(title), `${where}: 공지는 알림함 오른쪽 칸에 열려야 함`);
          const shown = await page.evaluate(() => { const list = document.querySelector('.inbox-list').getBoundingClientRect(), pane = document.querySelector('#inboxPane').getBoundingClientRect(), current = document.querySelector('#sbg [aria-current="true"]'); return { side: list.right <= pane.left + 1, current: current ? current.textContent : '', focus: document.activeElement.id }; });
          assert.ok(shown.side, `${where}: 알림함은 왼쪽 목록 | 오른쪽 내용`);
          assert.ok(shown.current.includes(title) && !shown.current.includes('읽지 않음'), `${where}: 연 공지는 목록에 표시되고 읽음으로 바뀌어야 함`);
          assert.equal(shown.focus, 'inboxPane', `${where}: 초점은 내용 칸으로`);
        }
        checkScreen(await page.evaluate(measure), screen, `${where} 공지`);
        await page.locator('#sclose').click();
        await page.locator('.sheet').waitFor({ state: 'detached' });

        // ② 출석: 수강증 화면
        item = await bell('출석');
        await item.click();
        await page.locator('main#view[data-view="att"]').waitFor();
        assert.equal(await page.locator('.sheet').count(), 0, `${where}: 출석 알림을 열면 알림함은 닫혀야 함`);

        // ③ 문의 답변: 소식 화면의 그 문의
        item = await bell('문의 답변');
        await item.click();
        await page.locator('main#view[data-view="ai"] #reply-screen_q1').waitFor();
        const reply = await page.evaluate(() => { const el = document.getElementById('reply-screen_q1'), b = el.getBoundingClientRect(); return { focus: document.activeElement === el, visible: b.top >= 0 && b.top < window.innerHeight }; });
        assert.ok(reply.focus && reply.visible, `${where}: 문의 답변 알림은 그 문의로 가야 함`);

        // ④ 심화 결과: 과정 화면의 심화과정
        item = await bell('심화');
        await item.click();
        await page.locator('main#view[data-view="sched"] [data-ssub="deep"][aria-pressed="true"]').waitFor();

        // ⑤ 홈의 새 소식에서 눌러도 같은 자리로 간다
        await tab(page, 'home');
        await page.locator('[data-home-inbox]').filter({ hasText: '화면 시험용 문의' }).click();
        await page.locator('main#view[data-view="ai"] #reply-screen_q1').waitFor();
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  // 최소 지원 환경(Android 7.0, Chrome 69 WebView)에는 globalThis가 없다. 그 이름 없이도 앱이 시작되어야 한다.
  // (실제 기기 확인은 Actions의 Android 7.0 에뮬레이터 검사가 하고, 여기서는 같은 실수를 먼저 잡는다)
  if (engine === 'chromium') test(`${engine}: globalThis가 없는 오래된 WebView에서도 앱이 시작된다`, async () => {
    const context = await browsers[engine].newContext({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    context.setDefaultTimeout(15_000);
    await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
    await context.addInitScript(() => { delete window.globalThis; });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${origin}/?demo=1&lang=ko`, { waitUntil: 'domcontentloaded' });
      await page.locator('#authForm').waitFor();
      await page.locator('.auth img.signature').waitFor();
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 화면별 배치 (계획(안) 4장): 중간 화면은 2열, 넓은 화면은 본문 칸이 넉넉하면(약 1,100px 이상의 창) 3열. 좁은 화면은 1.9.0의 구성 그대로다.
  test(`${engine}: 참가자 화면은 화면 단계에 맞춰 놓인다 (홈·수강증·심화과정·나)`, async () => {
    for (const [width, height] of LAYOUT_SIZES) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const { context, page, errors } = await enterDemo(engine, screen, 'p');
      try {
        await settle(page);
        // ① 홈: 오늘 강의 → 수료까지 → 빠른 메뉴 → 새 소식 | 2열 카드 | 3열(오늘 강의 2칸 + 수료까지), 새 소식은 오른쪽 세로 칸
        let where = `${screen.key} 홈`;
        const home = await page.evaluate(measureBoxes, { hero: ':scope > .hero', progress: ':scope > .home-progress', group: ':scope > .home-main', news: ':scope > .news', survey: '.home-survey', quick: '.quick' });
        const items = await page.locator('main#view .news [data-home-inbox]').count();
        const roomy = home.bodyWidth >= ROOMY;
        assert.equal(home.roomy, roomy, `${where}: 본문 칸 ${home.bodyWidth}px일 때 3열 배치 표시`);
        assert.equal(roomy, width >= 1100, `${where}: 3열 배치는 약 1,100px 이상의 창에서만`);
        if (screen.size !== 'expanded') {
          assert.equal(home.group, null, `${where}: 좁은·중간 화면은 1.9.0과 같은 구성`);
          assert.ok(items >= 1 && items <= 2, `${where}: 새 소식 ${items}건 (2건까지)`);
          if (screen.size === 'medium') { sameTop(home.progress, home.survey, `${where}: 수료까지와 만족도 조사는 나란히`); leftOf(home.progress, home.survey, `${where}: 수료까지 | 만족도 조사`); }
          else above(home.hero, home.progress, `${where}: 오늘 강의 아래에 수료까지`);
        } else {
          assert.ok(home.group, `${where}: 넓은 화면은 왼쪽 묶음이 있어야 함`);
          assert.ok(items > 2 && items <= 5, `${where}: 새 소식 ${items}건 (넓은 화면은 5건까지)`);
          if (roomy) {
            assert.equal(home.columns, 3, `${where}: 3열`);
            sameTop(home.hero, home.progress, `${where}: 오늘 강의와 수료까지의 위쪽 끝선`);
            leftOf(home.hero, home.progress, `${where}: 오늘 강의(2칸) | 수료까지`);
            near(home.hero.w, 2 * home.progress.w + GAP, `${where}: 오늘 강의는 2칸`, 2);
            near(home.group.x, home.hero.x, `${where}: 왼쪽 묶음의 왼쪽 끝선`);
            near(home.group.w, home.hero.w, `${where}: 왼쪽 묶음은 2칸`, 2);
            near(home.news.x, home.progress.x, `${where}: 새 소식은 오른쪽 세로 칸`);
            above(home.progress, home.news, `${where}: 수료까지 아래에 새 소식`);
          } else {
            for (const [name, b] of [['오늘 강의', home.hero], ['수료까지', home.progress], ['묶음', home.group], ['새 소식', home.news]]) near(b.w, home.bodyWidth, `${where}: ${name}은(는) 한 줄 전체`, 2);
          }
        }

        // ② 수강증: QR은 인식할 수 있는 크기(180px 이상)이고, 중간·넓은 화면에서는 옆에 출석 도장이 온다 (QR은 360px까지)
        where = `${screen.key} 수강증`;
        await tab(page, 'att');
        await settle(page);
        const att = await page.evaluate(measureBoxes, { pass: ':scope > .att-pass', stamps: ':scope > .att-stamps', online: ':scope > .att-online', qr: '.att-pass .qr-pass' });
        assert.ok(att.qr.w >= 180 && att.qr.w <= 360 + 1, `${where}: QR 폭 ${att.qr.w}px (180px 이상 360px 이하)`);
        near(att.qr.w, att.qr.h, `${where}: QR은 정사각형`);
        assert.ok(att.qr.x >= att.pass.x && att.qr.right <= att.pass.right + 1, `${where}: QR이 카드 안에 있어야 함`);
        assert.ok(att.qr.y >= att.view.y && att.qr.bottom <= att.view.bottom + 1, `${where}: QR이 밀지 않고 한 화면에 다 보여야 함 (아래 ${att.qr.bottom} · 본문 아래 ${att.view.bottom})`);
        if (screen.size === 'compact') above(att.pass, att.stamps, `${where}: 좁은 화면은 QR 아래에 출석 도장`);
        else {
          sameTop(att.pass, att.stamps, `${where}: QR과 출석 도장의 위쪽 끝선`);
          leftOf(att.pass, att.stamps, `${where}: QR | 출석 도장`);
          if (att.online) { near(att.online.x, att.stamps.x, `${where}: 온라인 출석은 출석 도장 아래`); above(att.stamps, att.online, `${where}: 출석 도장 아래에 온라인 출석`); }
        }

        // ②-2 과정(심화과정): 일정표의 동그라미는 날짜에만 그리고(세부 항목의 글자를 가리지 않게), 중간·넓은 화면에서는 날짜별로 나란히 놓는다
        // 심화과정은 보류 중이라 메뉴에 없다. 개발용 스위치로 켠 화면에서 확인한다.
        {
          const held = await enterDemo(engine, screen, 'p', HELD);
          try {
            const page = held.page;
            where = `${screen.key} 심화과정`;
            await tab(page, 'sched');
            await page.locator('[data-ssub="deep"]').click();
            await settle(page);
            const deep = await page.evaluate(() => {
              const view = document.querySelector('main#view'), cs = getComputedStyle(view), list = view.querySelector('.timeline');
              const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
              // 그려지는 꾸밈(::before)은 content가 빈 글자("")이고, 그려지지 않으면 none(엔진에 따라 normal·빈 값)
              const dotted = el => { const content = getComputedStyle(el, '::before').content; return !['none', 'normal', ''].includes(content); };
              return {
                bodyWidth: view.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
                cards: [...view.querySelectorAll(':scope > section')].map(box),
                days: [...list.children].map(box), dayDots: [...list.children].map(dotted),
                items: [...list.querySelectorAll('li li')].map(box), itemDots: [...list.querySelectorAll('li li')].map(dotted)
              };
            });
            assert.equal(deep.days.length, 3, `${where}: 3일 일정`);
            assert.ok(deep.dayDots.every(Boolean), `${where}: 날짜마다 동그라미가 있어야 함`);
            assert.ok(deep.itemDots.length >= 9 && !deep.itemDots.some(Boolean), `${where}: 세부 항목에는 동그라미를 그리지 않아야 함 (시간의 첫 글자를 가림)`);
            if (screen.size === 'compact') { above(deep.days[0], deep.days[1], `${where}: 좁은 화면은 날짜를 위아래로`); above(deep.days[1], deep.days[2], `${where}: 좁은 화면은 날짜를 위아래로`); }
            else {
              assert.equal(deep.cards.length, 2, `${where}: 일정 카드와 지원 카드`);
              for (const card of deep.cards) near(card.w, deep.bodyWidth, `${where}: 카드는 한 줄 전체`, 2);
              sameTop(deep.days[0], deep.days[1], `${where}: 1일차와 2일차의 위쪽 끝선`); sameTop(deep.days[1], deep.days[2], `${where}: 2일차와 3일차의 위쪽 끝선`);
              leftOf(deep.days[0], deep.days[1], `${where}: 1일차 | 2일차`); leftOf(deep.days[1], deep.days[2], `${where}: 2일차 | 3일차`);
              assert.ok(deep.days.every(day => day.w >= 170), `${where}: 날짜 칸 폭 ${deep.days.map(day => Math.round(day.w))} (170px 이상)`);
            }
            checkScreen(await page.evaluate(measure), screen, where);
            assert.deepEqual(held.errors, [], '앱 오류 (심화과정)');
          } finally { await held.context.close(); }
        }

        // ③ 나: 중간 화면은 2열 카드, 넓은 화면은 왼쪽 묶음 메뉴 + 오른쪽 내용
        where = `${screen.key} 나`;
        await tab(page, 'me');
        await settle(page);
        const readMe = () => page.evaluate(() => {
          const view = document.querySelector('main#view'), menu = view.querySelector(':scope > .side-menu'), body = view.querySelector(':scope > .side-body');
          const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
          return {
            menu: box(menu), body: box(body), sticky: menu ? getComputedStyle(menu).position : '',
            jumps: [...view.querySelectorAll('.side-menu [data-jump]')].map(b => b.dataset.jump),
            sections: [...view.querySelectorAll('[data-sec]')].map(s => s.dataset.sec),
            current: [...view.querySelectorAll('.side-menu [aria-current="true"]')].map(b => b.dataset.jump),
            tall: [...view.querySelectorAll('.side-menu [data-jump]')].every(b => b.getBoundingClientRect().height >= 44)
          };
        });
        const me = await readMe();
        assert.equal(me.sections.length, 7, `${where}: 묶음 7개 (${me.sections})`);
        if (screen.size !== 'expanded') assert.equal(me.menu, null, `${where}: 좁은·중간 화면에는 묶음 메뉴가 없어야 함`);
        if (screen.size === 'medium') {
          // 내 정보·수료증·설정은 한 줄 전체, 그 아래 개인정보와 약관 | 청년아카이브, 앱 정보 | 계정
          const cards = await page.evaluate(measureBoxes, Object.fromEntries(me.sections.map(key => [key, `:scope > [data-sec="${key}"]`])));
          for (const key of ['profile', 'cert', 'settings']) near(cards[key].w, cards.bodyWidth, `${where}: ${key} 묶음은 한 줄 전체`, 2);
          sameTop(cards.legal, cards.archive, `${where}: 개인정보와 약관 · 청년아카이브의 위쪽 끝선`); leftOf(cards.legal, cards.archive, `${where}: 개인정보와 약관 | 청년아카이브`);
          sameTop(cards.app, cards.account, `${where}: 앱 정보 · 계정의 위쪽 끝선`); leftOf(cards.app, cards.account, `${where}: 앱 정보 | 계정`);
          above(cards.settings, cards.legal, `${where}: 설정 아래에 개인정보와 약관`); above(cards.legal, cards.app, `${where}: 개인정보와 약관 아래에 앱 정보`);
        }
        if (screen.size === 'expanded') {
          assert.deepEqual(me.jumps, me.sections, `${where}: 왼쪽 메뉴의 항목과 순서는 오른쪽 내용의 묶음과 같아야 함`);
          sameTop(me.menu, me.body, `${where}: 메뉴와 내용의 위쪽 끝선`);
          leftOf(me.menu, me.body, `${where}: 왼쪽 메뉴 | 오른쪽 내용`);
          assert.equal(me.sticky, 'sticky', `${where}: 메뉴는 내용을 밀어도 자리에 남아야 함`);
          assert.ok(me.tall, `${where}: 메뉴 단추 높이 44px 이상`);
          assert.ok(me.body.w <= 720 + 1, `${where}: 내용 폭 ${me.body.w}px (읽기 좋은 폭 720px까지)`);
          assert.deepEqual(me.current, ['profile'], `${where}: 처음에는 첫 묶음에 표시`);
          // 메뉴를 누르면 그 묶음으로 가고 초점도 옮겨 간다
          await page.locator('.side-menu [data-jump="legal"]').click();
          await page.waitForFunction(() => {
            const section = document.querySelector('[data-sec="legal"]'), view = document.querySelector('main#view');
            const top = section.getBoundingClientRect().top - view.getBoundingClientRect().top;
            return top >= -1 && top < view.clientHeight / 2 && document.activeElement === section;
          });
          assert.deepEqual((await readMe()).current, ['legal'], `${where}: 누른 묶음에 표시`);
          // 손으로 밀어 맨 위로 가면 표시도 따라온다 (누른 직후 0.8초 동안은 누른 묶음에 표시를 둔다)
          await page.waitForTimeout(900);
          await page.evaluate(() => { document.querySelector('main#view').scrollTop = 0; });
          await page.waitForFunction(() => { const on = document.querySelectorAll('.side-menu [aria-current="true"]'); return on.length === 1 && on[0].dataset.jump === 'profile'; });
          await page.evaluate(() => { const view = document.querySelector('main#view'); view.scrollTop = view.scrollHeight; });
          await page.waitForFunction(() => { const on = document.querySelectorAll('.side-menu [aria-current="true"]'); return on.length === 1 && on[0].dataset.jump === 'account'; });
        }
        checkScreen(await page.evaluate(measure), screen, where);
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  test(`${engine}: 운영진 화면은 화면 단계에 맞춰 놓인다 (할 일·출석·심화 운영·수료증 발급 대장)`, async () => {
    for (const [width, height] of LAYOUT_SIZES) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const compact = screen.size === 'compact', expanded = screen.size === 'expanded';
      const { context, page, errors } = await enterDemo(engine, screen, 'a');
      try {
        const added = await page.evaluate(addDemoGraduates);
        assert.equal(added.names.length, 6, '시험 자료: 가상 참가자 6명');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('nav.tabs [data-tab]').first().waitFor();
        await page.locator('#splash').waitFor({ state: 'detached' });

        // ① 할 일: 목록 + 통계 카드 | 할 일 + 통계 2열 | 할 일(왼쪽 2칸) + 강의별 출석 그래프(오른쪽)
        let where = `${screen.key} 할 일`;
        await tab(page, 'dash');
        await settle(page);
        const dash = await page.evaluate(measureBoxes, { todo: ':scope > .dash-todo', chart: ':scope > .dash-chart', stats: ':scope > .dash-stats', org: ':scope > .dash-org', out: ':scope > .dash-export' });
        const roomy = dash.bodyWidth >= ROOMY;
        assert.equal(dash.roomy, roomy, `${where}: 본문 칸 ${dash.bodyWidth}px일 때 3열 배치 표시`);
        if (compact) { above(dash.todo, dash.chart, `${where}: 좁은 화면은 1열`); above(dash.chart, dash.stats, `${where}: 좁은 화면은 1열`); }
        else {
          assert.equal(dash.columns, roomy ? 3 : 2, `${where}: 본문 열 수`);
          sameTop(dash.todo, dash.chart, `${where}: 할 일과 강의별 출석의 위쪽 끝선`);
          leftOf(dash.todo, dash.chart, `${where}: 할 일 | 강의별 출석`);
          near(dash.todo.w, roomy ? 2 * dash.chart.w + GAP : dash.chart.w, `${where}: 할 일 폭 (넉넉한 창은 2칸)`, 2);
          near(dash.stats.x, dash.chart.x, `${where}: 통계는 강의별 출석 아래`);
          above(dash.chart, dash.stats, `${where}: 강의별 출석 아래에 통계`);
          leftOf(dash.org, dash.out, `${where}: 소속별 신청 | 자료 내보내기`);
        }

        // ② 출석: 스캐너 화면 가득 | 스캐너 + 최근 출석 2열 | 스캐너 + 최근 출석 + 회차별 집계 3칸
        where = `${screen.key} 출석`;
        await tab(page, 'scan');
        await settle(page);
        const scan = await page.evaluate(measureBoxes, { count: ':scope > .scan-count', card: ':scope > .scan-card', code: ':scope > .scan-code', recent: ':scope > .scan-recent' });
        // 카메라 칸은 카메라를 켜기 전에는 숨겨져 있다. 폭만 재려고 잠깐 보이게 한다 (카메라는 켜지 않는다)
        const reader = await page.evaluate(() => { const el = document.querySelector('#reader'); el.hidden = false; const b = el.getBoundingClientRect(); el.hidden = true; return { x: b.left, right: b.right, w: b.width }; });
        assert.ok(reader.w > 0 && reader.w <= 520 + 1 && reader.x >= scan.card.x && reader.right <= scan.card.right + 1, `${where}: 스캐너 폭 ${reader.w}px는 카드 안, 520px까지`);
        if (compact) { above(scan.count, scan.card, `${where}: 좁은 화면은 1열`); above(scan.card, scan.code, `${where}: 좁은 화면은 1열`); above(scan.code, scan.recent, `${where}: 좁은 화면은 1열`); }
        else if (roomy) {
          assert.equal(scan.columns, 3, `${where}: 3칸`);
          sameTop(scan.card, scan.recent, `${where}: 스캐너와 최근 출석의 위쪽 끝선`);
          sameTop(scan.card, scan.count, `${where}: 스캐너와 회차별 출석의 위쪽 끝선`);
          leftOf(scan.card, scan.recent, `${where}: 스캐너 | 최근 출석`);
          leftOf(scan.recent, scan.count, `${where}: 최근 출석 | 회차별 출석`);
          near(scan.code.x, scan.count.x, `${where}: 확인 코드는 회차별 출석 아래`);
          above(scan.count, scan.code, `${where}: 회차별 출석 아래에 확인 코드`);
        } else {
          near(scan.count.w, scan.bodyWidth, `${where}: 회차별 출석은 위에 한 줄 전체`, 2);
          above(scan.count, scan.card, `${where}: 회차별 출석 아래에 스캐너`);
          sameTop(scan.card, scan.recent, `${where}: 스캐너와 최근 출석의 위쪽 끝선`);
          leftOf(scan.card, scan.recent, `${where}: 스캐너 | 최근 출석`);
          near(scan.code.x, scan.card.x, `${where}: 확인 코드는 스캐너 아래`);
          above(scan.card, scan.code, `${where}: 스캐너 아래에 확인 코드`);
        }

        // ③ 심화 운영: 점호 · 점호 명단 | 팀 편성·방 배정. 넓은 화면은 팀 편성·방 배정을 표로
        // 심화 운영은 보류 중이라 메뉴에 없다. 개발용 스위치로 켠 화면에서 확인한다(선발자 자료도 그 화면에 다시 넣는다).
        {
          const held = await enterDemo(engine, screen, 'a', HELD);
          try {
            const page = held.page;
            await page.evaluate(addDemoGraduates);
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.locator('nav.tabs [data-tab]').first().waitFor();
            await page.locator('#splash').waitFor({ state: 'detached' });
            where = `${screen.key} 심화 운영`;
            await tab(page, 'course');
            await page.locator('[data-csub="deepops"]').click();
            await page.locator('main#view[data-sub="deepops"]').waitFor();
            await settle(page);
            const ops = await page.evaluate(measureBoxes, { roll: ':scope > .ops-roll', list: ':scope > .ops-rolllist', assign: ':scope > .ops-assign', table: '.ops-assign .table-wrap' });
            const rows = { table: await page.locator('.assign-table tbody tr').count(), list: await page.locator('.assign-row').count(), team: await page.locator('[data-as-team]').count(), room: await page.locator('[data-as-room]').count() };
            assert.equal(rows.team, added.selected, `${where}: 선발자마다 팀 고르기`);
            assert.equal(rows.room, added.selected, `${where}: 선발자마다 방 칸`);
            assert.deepEqual([rows.table, rows.list], expanded ? [added.selected, 0] : [0, added.selected], `${where}: 넓은 화면은 표, 그 밖에는 목록`);
            if (compact) above(ops.roll, ops.list, `${where}: 좁은 화면은 1열`);
            else {
              sameTop(ops.roll, ops.assign, `${where}: 안전 점호와 팀 편성의 위쪽 끝선`);
              leftOf(ops.roll, ops.assign, `${where}: 안전 점호 | 팀 편성·방 배정`);
              near(ops.list.x, ops.roll.x, `${where}: 점호 명단은 안전 점호 아래`);
              above(ops.roll, ops.list, `${where}: 안전 점호 아래에 점호 명단`);
            }
            // 팀과 방을 넣으면 표·목록 어느 쪽에서도 그대로 남는다
            await page.locator('[data-as-team]').first().selectOption('2');
            await page.waitForFunction(() => document.querySelector('[data-as-team]').value === '2');
            await page.locator('[data-as-room]').first().fill('301호');
            await page.locator('[data-as-room]').first().blur();
            await page.waitForFunction(() => document.querySelector('[data-as-room]').value === '301호' && document.activeElement !== document.querySelector('[data-as-room]'));
            assert.equal(await page.locator('[data-as-team]').first().inputValue(), '2', `${where}: 고른 팀`);
            checkScreen(await page.evaluate(measure), screen, where);
            assert.deepEqual(held.errors, [], '앱 오류 (심화 운영)');
          } finally { await held.context.close(); }
        }

        // ④ 수료증 발급 대장: 요약(1.9.0) | 표 | 표 + 미리보기 칸
        where = `${screen.key} 수료증 발급 대장`;
        await tab(page, 'course');
        await page.locator('[data-csub="staffs"]').click();
        await page.locator('main#view[data-sub="staffs"]').waitFor();
        await settle(page);
        const ledger = await page.evaluate(() => {
          const view = document.querySelector('main#view'), wrap = view.querySelector('.sticky-table'), split = view.querySelector(':scope > .split');
          return {
            rows: view.querySelectorAll('#certList tr').length, picks: view.querySelectorAll('#certList [data-cert]').length, split: split ? split.dataset.split : '',
            scrollX: wrap ? wrap.scrollWidth - wrap.clientWidth : 0, names: [...view.querySelectorAll('#certList th')].map(th => th.textContent.trim()),
            heads: [...view.querySelectorAll('.sticky-table thead th')].map(th => th.textContent.trim())
          };
        });
        if (compact) assert.deepEqual([ledger.rows, ledger.split], [0, ''], `${where}: 좁은 화면은 1.9.0과 같은 요약`);
        else {
          assert.equal(ledger.rows, 6, `${where}: 수료 요건을 채운 6명이 표에 보여야 함`);
          assert.deepEqual(ledger.heads, ['이름', '수강번호', '출석', '대장'], `${where}: 표 머리글`);
          assert.deepEqual([...ledger.names].sort(), [...added.names].sort(), `${where}: 표의 이름`);
          assert.ok(ledger.scrollX <= 0, `${where}: 표가 좌우로 ${ledger.scrollX}px 넘침`);   // 840px 근처의 좁은 창에서는 표 안에서 밀고 이름 열이 고정된다(이 시험의 크기 밖)
          assert.deepEqual([ledger.picks, ledger.split], expanded ? [6, 'cert'] : [0, ''], `${where}: 미리보기 칸은 넓은 화면에만`);
        }
        if (expanded) {
          // 이름을 누르면 오른쪽에 수료증이 미리 보이고, 주소에 남는다. 수료식 전이라 잠긴 미리보기다.
          let s = await page.evaluate(measureSplit);
          checkSplit(s, 'cert', where);
          assert.equal(s.current, '', `${where}: 처음에는 고른 참가자가 없어야 함`);
          const name = ledger.names[1];
          await page.locator('#certList [data-cert]').nth(1).click();
          await page.locator('#detailPane .cert').waitFor();
          await settle(page);
          s = await page.evaluate(measureSplit);
          checkSplit(s, 'cert', `${where} 미리보기`);
          assert.ok(s.paneText.includes(name) && s.current.includes(name), `${where}: 고른 참가자 '${name}'의 수료증이 보여야 함 (${s.paneText.slice(0, 40)})`);
          assert.match(s.hash, /^#course:staffs\/.+/, `${where}: 고른 참가자가 주소에 남아야 함`);
          assert.equal(s.focus, 'detailPane', `${where}: 초점은 미리보기 칸으로`);
          assert.deepEqual([await page.locator('#detailPane .cert.locked').count(), await page.locator('#detailPane .cert svg').count()], [1, 0], `${where}: 수료식 전에는 잠긴 미리보기, QR 없음`);
          await page.keyboard.press('Escape');
          assert.equal(await page.evaluate(() => !!(document.activeElement && document.activeElement.dataset.cert)), true, `${where}: Esc를 누르면 표의 고른 줄로 돌아가야 함`);
          checkScreen(await page.evaluate(measure), screen, `${where} 미리보기`);
        }
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  // 심사 (계획(안) 4장·5장): 팀 하나씩 넘김 | 팀 목록 + 채점표 2분할 | 팀 목록 + 채점표 + 순위. 운영진의 넓은 화면에는 집계 표와 '크게 보기'
  test(`${engine}: 심사는 팀 목록·채점표·순위를 나란히 보여 주고 집계 표가 한 화면에 들어온다`, async () => {
    for (const [width, height] of LAYOUT_SIZES) for (const role of ['a', 'j']) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const compact = screen.size === 'compact', where = `${screen.key} ${role === 'a' ? '운영진' : '심사위원'} 심사`;
      const { context, page, errors } = await enterDemo(engine, screen, role);
      try {
        if (role === 'a') { await tab(page, 'course'); await page.locator('[data-csub="judge"]').click(); }
        await page.locator('main#view[data-sub="judge"]').waitFor();
        await settle(page);
        const read = () => page.evaluate(() => {
          const view = document.querySelector('main#view'), cs = getComputedStyle(view), q = selector => view.querySelector(selector);
          const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
          const wrap = q('#tallyArea .table-wrap'), frozen = wrap && wrap.querySelector('tbody th');
          return {
            roomy: view.hasAttribute('data-roomy'), columns: cs.display === 'grid' ? cs.gridTemplateColumns.split(' ').length : 1,
            bodyWidth: view.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
            select: !!q('#tSel'), teams: [...view.querySelectorAll('[data-jteam]')].map(b => b.dataset.jteam),
            current: [...view.querySelectorAll('[data-jteam][aria-current="true"]')].map(b => b.dataset.jteam),
            split: box(q(':scope > .split')), rank: box(q(':scope > .judge-rank')), tally: box(q(':scope > .judge-tally')),
            groups: [...view.querySelectorAll('.rank-groups > *')].map(box),
            tallyScroll: wrap ? wrap.scrollWidth - wrap.clientWidth : null, frozen: frozen ? getComputedStyle(frozen).position : '',
            tallyHead: [...view.querySelectorAll('#tallyArea thead th')].map(th => th.textContent.trim()), tallyRows: view.querySelectorAll('#tallyArea tbody tr').length,
            title: (q('#detailPane h2') || { textContent: '' }).textContent.trim(), bars: [...view.querySelectorAll('[data-ci]')].map(r => r.value),
            save: q('#saveScore').textContent.trim(), pills: [...view.querySelectorAll('[data-jteam] .pill')].map(p => p.textContent.trim()),
            focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName.toLowerCase() : ''
          };
        });
        let j = await read();
        if (compact) {
          assert.ok(j.select && !j.teams.length && !j.split, `${where}: 좁은 화면은 1.9.0처럼 팀을 골라 하나씩 채점`);
          assert.equal(j.tally, null, `${where}: 집계 표는 넓은 화면에만`);
          await page.locator('#tSel').selectOption('3');
          await page.waitForFunction(() => document.querySelector('#tSel').value === '3');
        } else {
          assert.equal(j.select, false, `${where}: 팀 고르기 칸 대신 팀 목록`);
          assert.equal(j.teams.length, 10, `${where}: 팀 10개`);
          assert.deepEqual(j.current, ['0'], `${where}: 처음에는 첫 팀`);
          assert.equal(j.roomy, j.bodyWidth >= ROOMY, `${where}: 본문 칸 ${j.bodyWidth}px일 때 3열 배치 표시`);
          assert.equal(j.groups.length, 2, `${where}: 예선 조별 순위 2개`);
          if (j.roomy) {
            assert.equal(j.columns, 3, `${where}: 3열`);
            sameTop(j.split, j.rank, `${where}: 채점 칸과 순위의 위쪽 끝선`);
            leftOf(j.split, j.rank, `${where}: 팀 목록·채점표 | 순위`);
            above(j.groups[0], j.groups[1], `${where}: 오른쪽 좁은 칸의 조별 순위는 1열`);
          } else {
            above(j.split, j.rank, `${where}: 채점 칸 아래에 순위`);
            near(j.rank.w, j.bodyWidth, `${where}: 순위는 한 줄 전체`, 2);
            sameTop(j.groups[0], j.groups[1], `${where}: 조별 순위는 나란히`);
            leftOf(j.groups[0], j.groups[1], `${where}: A조 | B조`);
          }
          if (role === 'a' && screen.size === 'expanded') {
            // 집계 표: 10개 팀, 항목 4개 + 합계. 1180px부터는 좌우로 밀지 않고 다 보인다. 그보다 좁으면 표 안에서 밀고 팀 이름 열은 고정
            assert.equal(j.tallyRows, 10, `${where}: 집계 표 10개 팀`);
            assert.deepEqual(j.tallyHead, ['팀', '조', '심사', '독창성 (30)', '실현 가능성 (30)', '평화 가치 (25)', '발표 (15)', '합계 (100)', '결과'], `${where}: 집계 표 머리글`);
            assert.equal(j.frozen, 'sticky', `${where}: 팀 이름 열 고정`);
            near(j.tally.w, j.bodyWidth, `${where}: 집계 표는 한 줄 전체`, 2);
            if (width >= 1180) assert.ok(j.tallyScroll <= 0, `${where}: 집계 표가 좌우로 ${j.tallyScroll}px 넘침`);
            // 크게 보기: 화면 가득 창. 1180px부터는 10개 팀이 밀지 않고 한 화면에 들어온다
            await page.locator('#tallyBig').click();
            await page.locator('.sheet.full').waitFor();
            await settle(page);
            const big = await page.evaluate(() => {
              const sheet = document.querySelector('.sheet.full'), wrap = sheet.querySelector('.table-wrap'), b = sheet.getBoundingClientRect();
              return { x: b.left, y: b.top, right: b.right, bottom: b.bottom, scrollY: sheet.scrollHeight - sheet.clientHeight, scrollX: wrap.scrollWidth - wrap.clientWidth, rows: sheet.querySelectorAll('tbody tr').length, font: parseFloat(getComputedStyle(sheet.querySelector('td')).fontSize) };
            });
            assert.equal(big.rows, 10, `${where} 크게 보기: 10개 팀`);
            assert.ok(big.x >= 0 && big.y >= 0 && big.right <= width && big.bottom <= height, `${where} 크게 보기: 창이 화면 안에 있어야 함`);
            assert.ok(big.right - big.x >= width - 60, `${where} 크게 보기: 창 폭 ${big.right - big.x}px (화면 가득)`);
            assert.ok(big.font >= 16, `${where} 크게 보기: 글자 ${big.font}px (16px 이상)`);
            if (width >= 1180) assert.deepEqual([big.scrollX <= 0, big.scrollY <= 0], [true, true], `${where} 크게 보기: 10개 팀·5개 점수 열이 스크롤 없이 한 화면에 (좌우 ${big.scrollX}px · 위아래 ${big.scrollY}px)`);
            await page.keyboard.press('Escape');
            await page.locator('.sheet').waitFor({ state: 'detached' });
          } else assert.equal(j.tally, null, `${where}: 집계 표는 운영진의 넓은 화면에만`);
          // 팀을 누르면 오른쪽 채점표가 그 팀으로 바뀐다
          await page.locator('[data-jteam="3"]').click();
          await page.waitForFunction(() => document.querySelector('[data-jteam="3"]').getAttribute('aria-current') === 'true');
          j = await read();
          assert.ok(j.title.startsWith('4팀'), `${where}: 채점표 제목 '${j.title}'`);
          assert.deepEqual(j.current, ['3'], `${where}: 고른 팀 표시`);
          assert.equal(j.focus, 'detailPane', `${where}: 초점은 채점표로`);
        }
        // 점수를 바꿔 저장하면 채점표에 그 값이 남는다 (저장 뒤 예전 값으로 되돌아가 보이지 않는다)
        await page.locator('[data-ci="0"]').fill('25');
        await page.locator('#saveScore').click();
        await page.waitForFunction(() => document.querySelector('#saveScore').textContent.includes('고쳐'));
        await settle(page);
        j = await read();
        assert.equal(j.bars[0], '25', `${where}: 저장한 점수가 채점표에 남아야 함`);
        assert.equal(j.save, '점수 고쳐 저장', `${where}: 저장 단추 글자`);
        if (!compact) assert.equal(j.pills[3], '채점함', `${where}: 팀 목록의 채점 표시`);
        else assert.ok((await page.locator('#tSel option:checked').textContent()).trim().endsWith('✓'), `${where}: 팀 선택 상자의 채점 표시`);
        // 예선·본선 단추를 눌러도 초점이 그 단추에 남는다
        // 본선: 예선을 통과한 4팀만
        await page.locator('[data-round="본선"]').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('[data-round="본선"]').getAttribute('aria-pressed') === 'true');
        await settle(page);
        assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.dataset.round), '본선', `${where}: 본선 단추에 초점이 남아야 함`);
        j = await read();
        if (!compact) assert.equal(j.teams.length, 4, `${where}: 본선은 4팀`);
        checkScreen(await page.evaluate(measure), screen, `${where} 본선`);
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  // 사회적 대화(2.0.0): 자문위원 '대화' 탭과 운영진 '과정 > 사회적 대화'.
  // 문장이 긴 주제 목록과 글쓰기 칸이라 본문 칸이 좁으면 카드마다 한 줄 전체를 쓰고, 본문 칸이 넉넉하면(약 1,100px 이상의 창)
  // 서기 메모 | 정리문 확인(진행자)으로 놓는다. 맨 위 '지금 할 일'과 맨 아래 접어 둔 안내는 늘 한 줄 전체. 운영진은 토론 주제 | 테이블.
  test(`${engine}: 사회적 대화는 단계와 역할마다 빈 칸 없이 놓인다 (자문위원)`, async () => {
    const PARTS = { now: ':scope > .dlg-now', note: ':scope > .dlg-note', check: ':scope > .dlg-check', opinion: ':scope > .dlg-opinion', result: ':scope > .dlg-result', more: ':scope > .dlg-more' };
    for (const [width, height] of LAYOUT_SIZES) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const compact = screen.size === 'compact';
      // 모든 크기: 진행자(시연 자료 그대로) · 서기 · 진행자도 서기도 아닌 자문위원. 두 크기에서는 토론 종료 · 배정 전 · 투표 · 준비 단계도 본다
      const cases = [['discussion', 'facilitator'], ['discussion', 'scribe'], ['discussion', 'member']];
      if (width === 744 || width === 1180) cases.push(['done', 'member'], ['closed', 'none'], ['voting', 'member'], ['setup', 'member']);
      const { context, page, errors } = await enterDemo(engine, screen, 'p');
      try {
        for (const [phase, kind] of cases) {
          if (kind !== 'facilitator') { await page.evaluate(setDialogue, [phase, kind]); await reopen(page); }
          await tab(page, 'dlg');
          await settle(page);
          const where = `${screen.key} 대화(${phase}·${kind})`;
          const look = async note => {
            const m = await page.evaluate(measure);
            checkScreen(m, screen, where + note);
            checkFrame(m, screen, 'p', where + note);
            if (!compact) checkNoGap(m, where + note);
          };
          await look('');
          const d = await page.evaluate(measureBoxes, PARTS);
          const roomy = d.bodyWidth >= ROOMY;
          assert.equal(d.roomy, roomy, `${where}: 본문 칸 ${d.bodyWidth}px일 때 넉넉한 창 표시`);
          const full = (box, name) => { assert.ok(box, `${where}: ${name} 카드가 있어야 함`); if (!compact) near(box.w, d.bodyWidth, `${where}: ${name} 카드는 한 줄 전체`, 2); };
          const seated = ['closed', 'discussion', 'done'].includes(phase);
          full(d.now, '지금 할 일'); full(d.more, '주제와 안내');
          assert.equal(await page.locator('.dlg-now .now-seat').count(), seated && kind !== 'none' ? 1 : 0, `${where}: 내 테이블 번호는 배정된 뒤에만`);
          assert.equal(await page.locator('.now-steps [aria-current="step"]').count(), phase === 'done' ? await page.locator('.now-steps .now').count() : 1, `${where}: 순서에서 지금 단계는 하나`);
          // 할 일 단추는 하나뿐이고 손가락으로 누를 만큼 크다. 시간표와 안내는 접혀 있다
          const go = await page.evaluate(() => [...document.querySelectorAll('.dlg-now .btn')].map(el => el.getBoundingClientRect().height));
          assert.ok(go.length <= 1 && go.every(h => h >= 44), `${where}: 지금 할 일의 단추 ${go.length}개, 높이 ${go}`);
          assert.equal(await page.locator('.dlg-more details[open]').count(), 0, `${where}: 시간표와 안내는 접어 둠`);
          assert.equal(!!d.note, kind === 'facilitator' || kind === 'scribe', `${where}: 서기 메모는 진행자와 서기에게만`);
          assert.equal(!!d.check, kind === 'facilitator', `${where}: 정리문 확인은 진행자에게만`);
          assert.equal(!!d.opinion, kind !== 'none' && ['discussion', 'done'].includes(phase), `${where}: 의견 쪽지는 토론이 시작된 뒤 내 테이블에서`);
          if (phase === 'done') full(d.result, '정리 결과');
          if (d.note && d.check) {
            if (roomy) { sameTop(d.note, d.check, `${where}: 서기 메모와 정리문 확인의 위쪽 끝선`); leftOf(d.note, d.check, `${where}: 서기 메모 | 정리문 확인`); }
            else { above(d.note, d.check, `${where}: 서기 메모 아래에 정리문 확인`); full(d.note, '서기 메모'); full(d.check, '정리문 확인'); }
          } else if (d.note) full(d.note, '서기 메모');
          // 서기 메모 세 칸: 나온 의견 · 함께 동의한 점 · 다른 의견. 남은 시간과 이름 없는 쪽지가 같은 화면에 있다
          if (d.note) {
            const boxes = await page.evaluate(() => [...document.querySelectorAll('.dlg-note [data-note]')].map(el => { const q = el.getBoundingClientRect(), c = el.closest('.card').getBoundingClientRect(); return { inside: q.left >= c.left && q.right <= c.right, x: Math.round(q.left), y: Math.round(q.top), w: Math.round(q.width), h: Math.round(q.height) }; }));
            assert.equal(boxes.length, 3, `${where}: 서기 메모는 세 칸`);
            assert.ok(boxes.every(q => q.inside && q.h >= 80 && q.w >= 160), `${where}: 메모 칸 크기 ${JSON.stringify(boxes)}`);
            assert.equal(await page.locator('.dlg-note #slipCount').count(), 1, `${where}: 쪽지 수가 메모와 같은 카드에 있어야 함`);
          }
          await shoot(page, engine, screen, `대화-${phase}-${kind}`);

          // 서기 메모: 쓰던 글은 회전·창 크기 변경으로 화면 단계가 바뀌어도 남는다 (다시 불러오지 않는다)
          if (kind === 'scribe') {
            const memo = '- 화면을 돌려도 남아야 하는 메모';
            await page.locator('#note_ideas').fill(memo);
            await page.evaluate(() => { window.__sameDocument = true; });
            for (const [w, h] of [[1180, 820], [744, 1133], [390, 844], [width, height]]) {
              await page.setViewportSize({ width: w, height: h });
              await page.waitForFunction(expected => document.documentElement.dataset.size === expected, sizeClass(w));
              await settle(page);
              assert.equal(await page.locator('#note_ideas').inputValue(), memo, `${where}: ${w}x${h}로 바꾼 뒤에도 쓰던 메모가 남아야 함`);
              assert.equal(await page.evaluate(() => window.__sameDocument), true, `${where}: 다시 불러오지 않아야 함`);
            }
            await page.locator('#noteSave').click();
            await page.waitForFunction(() => /저장됨/.test(document.querySelector('#noteState').textContent));
          }
          // 정리 결과: 함께 동의한 점과 다른 의견이 나란히, 전체·주제별·내 테이블로 나눠 본다
          if (phase === 'done' && kind === 'member' && d.result) {
            for (const view of ['topic', 'mine', 'all']) {
              await page.locator(`[data-dlg-view="${view}"]`).click();
              assert.equal(await page.locator(`[data-dlg-view="${view}"]`).getAttribute('aria-pressed'), 'true', `${where}: 결과 보기 ${view}`);
              await look(` 결과 ${view}`);
            }
            const two = await page.evaluate(() => { const c = document.querySelector('.res-two'); if (!c) return null; const [q, z] = [...c.children].map(el => el.getBoundingClientRect()); return { top: Math.abs(q.top - z.top), gap: z.left - q.right }; });
            assert.ok(two && two.top <= 1 && two.gap >= 0, `${where}: 동의한 점 | 다른 의견 ${JSON.stringify(two)}`);
            assert.match(await page.locator('.dlg-result').innerText(), /기관/, `${where}: 기관 입장이 아니라는 안내`);
          }
          // 투표: 선택 주제를 정해진 수만큼 고르면 단추가 켜지고, 보낸 뒤에는 '투표 완료'로 바뀐다
          if (phase === 'voting') {
            assert.equal(await page.locator('#voteBtn').isDisabled(), true, `${where}: 고르기 전에는 투표 단추가 꺼져 있어야 함`);
            const boxes = await page.locator('[data-vote]').count();
            assert.ok(boxes >= 3, `${where}: 선택 주제 ${boxes}개`);
            // 고를 때마다 화면이 다시 그려지므로(칸이 새로 만들어짐) 한 번씩 누르고 고른 수가 늘었는지 본다
            for (let i = 0; i < 3; i++) {
              await page.locator('[data-vote]:not(:checked)').first().click();
              await page.waitForFunction(count => document.querySelectorAll('[data-vote]:checked').length === count, i + 1);
            }
            assert.equal(await page.locator('[data-vote]:checked').count(), 3, `${where}: 3개를 골랐어야 함`);
            assert.equal(await page.locator('[data-vote]:not(:checked):not(:disabled)').count(), 0, `${where}: 다 고르면 나머지는 고를 수 없어야 함`);
            await look(' 고른 뒤');
            await page.locator('#voteBtn').click();
            await page.locator('main#view h2', { hasText: '투표했어요' }).waitFor();
            await look(' 투표 뒤');
          }
        }
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  test(`${engine}: 사회적 대화는 단계와 역할마다 빈 칸 없이 놓인다 (운영진)`, async () => {
    const PARTS = { run: ':scope > .dlgops-run', program: ':scope > .dlg-program', topics: ':scope > .dlgops-topics', tables: ':scope > .dlgops-tables', all: ':scope > .dlgops-all', reset: ':scope > .dlgops-reset' };
    for (const [width, height] of LAYOUT_SIZES) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const compact = screen.size === 'compact';
      const { context, page, errors } = await enterDemo(engine, screen, 'a');
      try {
        const where = `${screen.key} 과정-사회적 대화`;
        await tab(page, 'course');
        await page.locator('main#view[data-sub="dlg"] #dlgProgram').waitFor();
        await settle(page);
        const m = await page.evaluate(measure);
        checkScreen(m, screen, where);
        checkFrame(m, screen, 'a', where);
        if (!compact) checkNoGap(m, where);
        const d = await page.evaluate(measureBoxes, PARTS);
        const roomy = d.bodyWidth >= ROOMY;
        for (const [name, box] of [['진행', d.run], ['행사 시간표', d.program], ['전체 종합 정리', d.all], ['리허설·초기화', d.reset]]) {
          assert.ok(box, `${where}: ${name} 카드가 있어야 함`);
          if (!compact) near(box.w, d.bodyWidth, `${where}: ${name} 카드는 한 줄 전체`, 2);
        }
        if (roomy) { sameTop(d.topics, d.tables, `${where}: 토론 주제와 테이블의 위쪽 끝선`); leftOf(d.topics, d.tables, `${where}: 토론 주제 | 테이블`); }
        else { above(d.topics, d.tables, `${where}: 토론 주제 아래에 테이블`); if (!compact) { near(d.topics.w, d.bodyWidth, `${where}: 토론 주제는 한 줄 전체`, 2); near(d.tables.w, d.bodyWidth, `${where}: 테이블은 한 줄 전체`, 2); } }
        // 진행자·서기 고르기 상자가 카드 밖으로 나가지 않는다 (이름이 길어도 칸 안에서 줄어든다)
        const selects = await page.evaluate(() => [...document.querySelectorAll('.dlgops-tables select')].map(el => { const b = el.getBoundingClientRect(), c = el.closest('.card').getBoundingClientRect(); return b.left >= c.left - 1 && b.right <= c.right + 1 && b.height >= 28; }));
        assert.ok(selects.length >= 2 && selects.every(Boolean), `${where}: 진행자·서기 고르기 상자 ${selects.length}개가 카드 안에 있어야 함`);

        // 대형 화면(행사장 송출): 좁은 화면은 아래 창, 중간·넓은 화면은 화면 가득 창. 남은 시간이 크게 보인다
        await page.locator('#dlgScreen').click();
        await page.locator('.sheet .dlg-big').waitFor();
        const big = await page.evaluate(() => {
          const sheet = document.querySelector('.sheet'), b = sheet.getBoundingClientRect(), time = sheet.querySelector('.big-clock [data-dlg-timer]');
          return { x: b.left, y: b.top, right: b.right, bottom: b.bottom, full: sheet.classList.contains('full'), time: time ? time.textContent.trim() : '', font: time ? parseFloat(getComputedStyle(time).fontSize) : 0, timeRight: time ? time.getBoundingClientRect().right : 0 };
        });
        assert.ok(big.x >= 0 && big.y >= 0 && big.right <= width && big.bottom <= height, `${where} 대형 화면: 창이 화면 안에 있어야 함`);
        assert.match(big.time, /^\d{1,2}:\d{2}$/, `${where} 대형 화면: 토론 남은 시간 "${big.time}"`);
        assert.ok(big.font >= 64 && big.timeRight <= big.right, `${where} 대형 화면: 남은 시간 글자 ${big.font}px (64px 이상, 창 안)`);
        if (compact) near(big.bottom, height, `${where} 대형 화면: 좁은 화면은 아래에서 올라오는 창`);
        else assert.ok(big.full && big.right - big.x >= width - 60 && big.bottom - big.y >= height - 60, `${where} 대형 화면: 화면 가득 창 (${Math.round(big.right - big.x)}x${Math.round(big.bottom - big.y)})`);
        // 테이블 번호와 주제, 다음 순서가 함께 보이고 옆으로 넘치지 않는다
        const board = await page.evaluate(() => {
          const sheet = document.querySelector('.sheet'), box = sheet.getBoundingClientRect(), body = document.querySelector('#bigBody');
          return { tables: body.querySelectorAll('.big-tables > *').length, next: body.querySelector('.big-next')?.textContent.trim() || '', over: [...body.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > box.right + 1).length, hot: !!body.querySelector('.big-clock.hot') };
        });
        assert.ok(board.tables >= 6 && board.next && !board.over && !board.hot, `${where} 대형 화면: 테이블·다음 순서 ${JSON.stringify(board)}`);
        await shoot(page, engine, screen, '과정-사회적 대화-대형 화면');
        await page.locator('#sclose').click();
        await page.locator('.sheet').waitFor({ state: 'detached' });
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  // 메뉴는 자격과 스위치를 따른다 (운영·시연 빌드와 같은 기본 상태: 스위치 꺼짐)
  test(`${engine}: 대화 탭은 자문위원에게만 보이고, 보류 중인 심화과정은 메뉴와 주소로 열리지 않는다`, async () => {
    const screen = { width: 1180, height: 820, key: '1180x820', size: 'expanded' };
    let session = await enterDemo(engine, screen, 'p');
    try {
      const { page, errors } = session;
      // 참가자 과정: 기본과정만 보인다. 주소에 심화과정을 적어도 기본과정이 열리고 주소도 고쳐진다
      await tab(page, 'sched');
      assert.deepEqual((await page.locator('[data-ssub]').allTextContents()).map(text => text.trim()), [`기본과정 ${LECTURES.length}강`], '참가자 과정 구분에는 기본과정만');
      await page.evaluate(() => { location.hash = '#sched:deep'; });
      await page.waitForFunction(() => location.hash === '#sched');
      assert.equal(await page.locator('main#view > .split[data-split="lec"]').count(), 1, '주소에 심화과정을 적어도 기본과정 화면');
      // 홈: 심화과정 지원 카드가 없다
      await tab(page, 'home');
      assert.equal(await page.locator('main#view h2', { hasText: DEEP.title }).count(), 0, '홈에 심화과정 지원 카드가 없어야 함');
      // 예전에 받은 심화 결과 알림을 눌러도 과정(기본과정) 화면
      await page.evaluate(() => {
        const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), me = data.me.uid, now = Date.now();
        data.deepApps[me] = { uid: me, essay: '화면 시험용 지원서', theme: '기타', arrival: '아직 모름', status: 'selected', at: now - 86_400_000, decidedAt: now - 1_800_000 };
        localStorage.setItem(key, JSON.stringify(data));
      });
      await reopen(page);
      await page.locator('#bellBtn').click();
      await page.locator('#sbg [data-inbox-index]').filter({ hasText: /^심화 ·/ }).first().click();
      await page.locator('main#view[data-view="sched"] > .split[data-split="lec"]').waitFor();
      assert.equal(await page.locator('[data-ssub="deep"]').count(), 0, '심화 결과 알림을 눌러도 심화과정 구분은 보이지 않아야 함');
      checkScreen(await page.evaluate(measure), screen, '심화 결과 알림 뒤');

      // 자문위원이 아닌 참가자: '대화' 탭이 없고, 주소로도 열리지 않는다
      await page.evaluate(makeNonMember);
      await reopen(page);
      const names = () => page.locator('nav.tabs [data-tab] span').allTextContents();
      assert.deepEqual(await names(), MENU.p.filter(name => name !== '대화'), "자문위원이 아니면 메뉴에 '대화'가 없어야 함");
      await page.evaluate(() => { location.hash = '#dlg'; });
      await settle(page);
      assert.equal(await page.locator('main#view').getAttribute('data-view'), 'sched', "주소에 '대화'를 적어도 보던 화면 그대로");
      await page.waitForFunction(() => location.hash === '#sched');
      checkScreen(await page.evaluate(measure), screen, '자문위원이 아닌 참가자');
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await session.context.close(); }

    session = await enterDemo(engine, screen, 'a');
    try {
      const { page, errors } = session;
      const subs = async () => (await page.locator('[data-csub]').allTextContents()).map(text => text.trim());
      await tab(page, 'course');
      assert.deepEqual(await subs(), ['사회적 대화', '강의', '해커톤 심사', '운영 설정'], '운영진 과정 구분에 심화 선발·심화 운영이 없어야 함');
      assert.equal(await page.locator('main#view').getAttribute('data-sub'), 'dlg', '과정 탭의 첫 화면은 사회적 대화');
      await page.waitForFunction(() => location.hash === '#course:dlg');
      await page.evaluate(() => { location.hash = '#course:deepops'; });
      await settle(page);
      assert.equal(await page.locator('main#view').getAttribute('data-sub'), 'dlg', '주소에 심화 운영을 적어도 열리지 않아야 함');
      await page.waitForFunction(() => location.hash === '#course:dlg');
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await session.context.close(); }

    // 개발용 스위치를 켜면 심화 구분이 다시 보인다 (보류 화면 시험이 쓰는 길)
    session = await enterDemo(engine, screen, 'a', HELD);
    try {
      const { page } = session;
      await tab(page, 'course');
      assert.deepEqual((await page.locator('[data-csub]').allTextContents()).map(text => text.trim().replace(/\d+$/, '')), ['사회적 대화', '강의', '심화 선발', '심화 운영', '해커톤 심사', '운영 설정'], '스위치를 켠 개발용 화면의 과정 구분');
    } finally { await session.context.close(); }
  });

  // 화면이 낮은 가로 휴대폰: 왼쪽 메뉴가 화면보다 길면 메뉴 안에서 밀어 모든 단추에 닿을 수 있어야 한다
  test(`${engine}: 가로로 돌린 휴대폰에서도 모든 메뉴에 닿는다`, async () => {
    for (const [width, height] of [[667, 375], [844, 390]]) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const { context, page, errors } = await enterDemo(engine, screen, 'a');
      try {
        for (const key of ['dash', 'people', 'scan', 'noti', 'course']) {
          const button = page.locator(`nav.tabs [data-tab="${key}"]`);
          await button.scrollIntoViewIfNeeded();
          const b = await button.boundingBox();
          assert.ok(b.y >= 0 && b.y + b.height <= height + 1, `${screen.key}: 메뉴 '${key}'가 화면 안에 들어와야 함`);
          await button.click();
          await page.locator(`main#view[data-view="${key}"]`).waitFor();
        }
        await settle(page);
        checkScreen(await page.evaluate(measure), screen, `${screen.key} 운영진 과정`);
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });
}
