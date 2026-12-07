/**
 * Unit tests for xml-integration/feed-url.ts (HA-2.47): a feed URL printed to a log
 * carries no credential — neither in the query string nor in the path (`/key/<value>`).
 * Every key and token below is made up.
 *
 * Runner: npx tsx --test xml-integration/__tests__/feed-url.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedUrlForLog } from '../feed-url';

const FAKE = 'FAKEKEY-not-a-real-supplier-key';

test('feedUrlForLog: key in the query string is dropped', () => {
  const out = feedUrlForLog(`https://b2b.example.pl/export.php?key=${FAKE}`);
  assert.equal(out, 'https://b2b.example.pl/export.php');
  assert.ok(!out.includes(FAKE));
});

test('feedUrlForLog: every query parameter is dropped (client= and token=)', () => {
  const out = feedUrlForLog(`https://hurt.example.pl/edi/export-offer.php?client=a@b.pl&language=pol&token=${FAKE}&type=full`);
  assert.equal(out, 'https://hurt.example.pl/edi/export-offer.php');
});

test('feedUrlForLog: key in the path (/key/<value>) is hidden', () => {
  const out = feedUrlForLog(`https://feed.spechurt.eu/key/${FAKE}`);
  assert.equal(out, 'https://feed.spechurt.eu/key/<hidden>');
  assert.ok(!out.includes(FAKE));
});

test('feedUrlForLog: key in the path followed by more path, a query and a fragment', () => {
  const out = feedUrlForLog(`https://feed.spechurt.eu/key/${FAKE}/heavy.xml?format=xml&key=${FAKE}#top`);
  assert.equal(out, 'https://feed.spechurt.eu/key/<hidden>/heavy.xml');
  assert.ok(!out.includes(FAKE));
});

test('feedUrlForLog: /KEY/ in any letter case is hidden too', () => {
  assert.equal(feedUrlForLog(`https://feed.example.eu/Key/${FAKE}`), 'https://feed.example.eu/Key/<hidden>');
});

test('feedUrlForLog: user:password in the URL is dropped', () => {
  assert.equal(feedUrlForLog(`https://user:${FAKE}@feed.example.eu/x.xml`), 'https://feed.example.eu/x.xml');
});

test('feedUrlForLog: a URL without credentials is unchanged', () => {
  const url = 'https://b2b.kolba.pl/assets/integrations/instance/megaimport/KOLBAB2B.xml';
  assert.equal(feedUrlForLog(url), url);
});

test('feedUrlForLog: an empty key leaves no trailing secret and no crash', () => {
  assert.equal(feedUrlForLog('https://feed.spechurt.eu/key/'), 'https://feed.spechurt.eu/key/');
});
