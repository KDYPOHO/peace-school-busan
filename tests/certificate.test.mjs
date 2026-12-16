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
