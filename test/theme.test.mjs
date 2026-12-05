/**
 * The theme bootstrap runs inline in <head>, before first paint, so a dark OS
 * preference does not flash a light page. It also has to respect an explicit
 * user choice — choosing light at night must survive a reload.
 *
 * This test evaluates the shipped inline script against a fake DOM rather than
 * trusting the source by eye; the bug it guards against was exactly an
 * "either branch adds dark" mistake.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

const match = html.match(/<script>\s*\/\* Apply the saved theme[\s\S]*?<\/script>/);
if (!match) throw new Error('theme bootstrap script not found in index.html');

const source = match[0].replace(/^<script>/, '').replace(/<\/script>$/, '');

function applied({ saved, osDark }) {
  const classes = new Set();
  const document = { documentElement: { classList: { add: (c) => classes.add(c) } } };
  const localStorage = { getItem: () => saved };
  const media = () => ({ matches: osDark });
  const window = { matchMedia: media };

  // eslint-disable-next-line no-new-func
  new Function('document', 'localStorage', 'window', 'matchMedia', source)(document, localStorage, window, media);
  return classes.has('dark');
}

test('saved dark wins over a light OS preference', () => {
  assert.equal(applied({ saved: 'dark', osDark: false }), true);
});

test('saved light wins over a dark OS preference', () => {
  // The regression: the bootstrap added .dark for both stored values.
  assert.equal(applied({ saved: 'light', osDark: true }), false);
});

test('no preference follows the OS', () => {
  assert.equal(applied({ saved: null, osDark: true }), true);
  assert.equal(applied({ saved: null, osDark: false }), false);
});

test('an unknown stored value falls back to the OS', () => {
  assert.equal(applied({ saved: 'system', osDark: true }), true);
  assert.equal(applied({ saved: '', osDark: false }), false);
});
