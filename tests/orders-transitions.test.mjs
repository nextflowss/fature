import test from 'node:test';
import assert from 'node:assert/strict';
import { nextNativeStatus } from '../base44/functions/manageKitchen/nativeTransition.mjs';

test('received is accepted into preparing', () => assert.equal(nextNativeStatus('received','delivery'),'preparing'));
test('preparing moves to ready', () => assert.equal(nextNativeStatus('preparing','pickup'),'ready'));
test('ready delivery is dispatched before completion', () => assert.equal(nextNativeStatus('ready','delivery'),'out_for_delivery'));
test('ready pickup completes without delivery stage', () => assert.equal(nextNativeStatus('ready','pickup'),'completed'));
test('dispatched delivery can be delivered', () => assert.equal(nextNativeStatus('out_for_delivery','delivery'),'completed'));
test('cancelled and completed cannot be advanced', () => {
  assert.equal(nextNativeStatus('cancelled','delivery'),null);
  assert.equal(nextNativeStatus('completed','pickup'),null);
});
