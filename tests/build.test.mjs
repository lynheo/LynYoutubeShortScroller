import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, buildZip } from '../build.mjs';

test('crc32 체크값', () => assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926));

test('buildZip: PK 헤더/끝 레코드와 파일명이 들어간다', () => {
  const zip = buildZip([{ name: 'manifest.json', data: Buffer.from('{}') }, { name: 'icons/icon16.png', data: Buffer.from([1, 2, 3]) }]);
  assert.deepEqual([...zip.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual([...zip.subarray(-22, -18)], [0x50, 0x4b, 0x05, 0x06]);
  assert.ok(zip.includes(Buffer.from('manifest.json')));
  assert.ok(zip.includes(Buffer.from('icons/icon16.png')));
});
