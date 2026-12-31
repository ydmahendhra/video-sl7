import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { DEFAULT_NATIVE_UNIT, AD_FRAME_ORIGIN, resolveNativeUnit, nativePlacementGroup, getNativeAdFrame, mountNativeAdFrame } from '../src/utils/adFrame.js';

test('only configured valid provider-issued native IDs override the supplied default', () => {
  assert.equal(resolveNativeUnit('home', ''), DEFAULT_NATIVE_UNIT);
  assert.equal(resolveNativeUnit('home', '{"home":"not-an-ad-id"}'), DEFAULT_NATIVE_UNIT);
  const sample = '1234567890abcdef1234567890abcdef';
  assert.equal(resolveNativeUnit('home', JSON.stringify({ home: sample })), sample);
  assert.equal(resolveNativeUnit('watch', JSON.stringify({ home: sample })), DEFAULT_NATIVE_UNIT);
  assert.equal(nativePlacementGroup('/', 'banner'), 'home');
  assert.equal(nativePlacementGroup('/watch/series/1', 'sidebar'), 'watch-sidebar');
  assert.equal(nativePlacementGroup('/watch/series/1', 'native-player'), 'watch-player');
  assert.equal(nativePlacementGroup('/donghua/series', 'banner'), 'details');
});

test('native frames retain publisher attribution and origin isolation', () => {
  const windowBefore = globalThis.window;
  const frameBefore = globalThis.HTMLIFrameElement;
  try {
    globalThis.window = {location: {origin: 'https://www.donghuatamil.site'}};
    globalThis.HTMLIFrameElement = class {};
    const fallback = getNativeAdFrame(DEFAULT_NATIVE_UNIT, 'unit-test-a');
    assert.equal(new URL(fallback.url).origin, globalThis.window.location.origin);
    assert.equal(fallback.expectedOrigin, 'null');
    let sandbox;
    const frame = {setAttribute(name, value) { if (name === 'sandbox') sandbox = value; }};
    mountNativeAdFrame(frame, fallback);
    assert.equal(frame.referrerPolicy, 'origin');
    assert.doesNotMatch(sandbox, /allow-same-origin/);
    globalThis.HTMLIFrameElement.prototype.credentialless = false;
    const isolated = getNativeAdFrame(DEFAULT_NATIVE_UNIT, 'unit-test-b');
    assert.equal(new URL(isolated.url).origin, AD_FRAME_ORIGIN);
    assert.equal(isolated.expectedOrigin, AD_FRAME_ORIGIN);
    mountNativeAdFrame(frame, isolated);
    assert.equal(frame.credentialless, true);
    assert.match(sandbox, /allow-same-origin/);
    globalThis.window.location.origin = AD_FRAME_ORIGIN;
    assert.equal(getNativeAdFrame(DEFAULT_NATIVE_UNIT, 'unit-test-c'), null);
  } finally {
    if (windowBefore === undefined) delete globalThis.window;
    else globalThis.window = windowBefore;
    if (frameBefore === undefined) delete globalThis.HTMLIFrameElement;
    else globalThis.HTMLIFrameElement = frameBefore;
  }
});

test('static native document has a valid script and does not refresh or synthesize impressions', () => {
  const html = readFileSync(new URL('../public/assets/ad-frame-v4.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Script(script));
  assert.match(script, /script\.src = 'https:\/\/bauval\.org\/21\/' \+ key/);
  assert.ok(script.indexOf('slot.appendChild(root)') < script.indexOf('slot.insertBefore(script, root)'));
  assert.doesNotMatch(script, /location\.reload|\.click\(|document\.write/);
  assert.match(script, /tag === 'A'/);
  assert.match(script, /querySelectorAll\('img,iframe,video,a,canvas,svg,a \*'\)/);
});
