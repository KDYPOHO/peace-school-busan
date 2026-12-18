import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { APP } from '../www/js/config.js';

// 총괄 지시(2026-12-16): 수료증 발급 기관은 항상 공식 명칭 "민주평화통일자문회의"
test('certificate issuer is always the official name', () => {
  assert.equal(APP.certIssuer, '민주평화통일자문회의');
  const app = readFileSync(new URL('../www/js/app.js', import.meta.url), 'utf8');
  const cert = app.slice(app.indexOf('function certHtml'), app.indexOf('function printCert'));
  assert.match(cert, /class="issuer"><img[^>]*>\$\{esc\(APP\.certIssuer\)\}/);
  assert.match(app, /<dt>발급<\/dt><dd>\$\{esc\(APP\.certIssuer\)\}<\/dd>/);
});

// 총괄 지시(2026-12-16): 수료증은 실제 상장 크기(A4 세로 210×297mm)로 인쇄, 진위 확인 QR 없음
test('certificate prints at A4 portrait and carries no QR', () => {
  const app = readFileSync(new URL('../www/js/app.js', import.meta.url), 'utf8');
  const cert = app.slice(app.indexOf('function certHtml'), app.indexOf('function printCert'));
  assert.doesNotMatch(cert, /qrSvg|cert-qr/);
  // 2.0.0 화면 규칙 3층에서는 인쇄 규칙이 배치 층(css/layout.css)에 있다
  const css = readFileSync(new URL('../www/css/layout.css', import.meta.url), 'utf8');
  assert.match(css, /@page\{size:A4 portrait;margin:0\}/);
  assert.match(css, /#printHost \.cert\{[^}]*width:210mm;height:297mm/);
});
