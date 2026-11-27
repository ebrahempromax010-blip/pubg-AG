import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMediaSize, isImageFile, isVideoFile } from './media';

test('isImageFile detects image mime types and common mobile extensions', () => {
  assert.equal(isImageFile({ type: 'image/jpeg', name: 'photo.jpg' }), true);
  assert.equal(isImageFile({ type: '', name: 'IMG_2026.HEIC' }), true);
  assert.equal(isImageFile({ type: 'video/mp4', name: 'clip.mp4' }), false);
});

test('isVideoFile detects video mime types and common mobile extensions', () => {
  assert.equal(isVideoFile({ type: 'video/mp4', name: 'promo.mp4' }), true);
  assert.equal(isVideoFile({ type: '', name: 'story.MOV' }), true);
  assert.equal(isVideoFile({ type: 'image/png', name: 'banner.png' }), false);
});

test('formatMediaSize formats bytes, kilobytes, and megabytes cleanly', () => {
  assert.equal(formatMediaSize(0), '0 B');
  assert.equal(formatMediaSize(512), '512 B');
  assert.equal(formatMediaSize(2048), '2 KB');
  assert.equal(formatMediaSize(2.5 * 1024 * 1024), '2.5 MB');
});
