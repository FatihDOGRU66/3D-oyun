import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addItemToInventory,
  countTotalInventoryItems,
  getItemEffect,
  useSingleInventoryItem,
} from './inventory';
import { ENTERABLE_PLACES } from './worldData';

test('addItemToInventory stacks duplicate purchases and counts total items', () => {
  let inv = addItemToInventory([], {
    name: 'Soğuk Su',
    category: 'Market',
    price: 15,
  });
  inv = addItemToInventory(inv, {
    name: 'Soğuk Su',
    category: 'Market',
    price: 15,
  });
  inv = addItemToInventory(inv, {
    name: 'Türk Kahvesi',
    category: 'Kafe & Çay Evi',
    price: 50,
  });

  assert.equal(inv.length, 2);
  assert.equal(inv[0].quantity, 2);
  assert.equal(inv[1].quantity, 1);
  assert.equal(countTotalInventoryItems(inv), 3);
});

test('useSingleInventoryItem consumes items one by one until depleted', () => {
  let inv = addItemToInventory([], {
    name: 'Enerji İçeceği',
    category: 'Market',
    price: 45,
  });
  inv = addItemToInventory(inv, {
    name: 'Enerji İçeceği',
    category: 'Market',
    price: 45,
  });

  const firstUse = useSingleInventoryItem(inv, 'Enerji İçeceği');
  assert.ok(firstUse.usedItem);
  assert.equal(firstUse.inventory.length, 1);
  assert.equal(firstUse.inventory[0].quantity, 1);
  assert.ok(firstUse.effect.speedBoostSec > 0);
  assert.ok(firstUse.notice.includes('Kalan: 1'));

  const secondUse = useSingleInventoryItem(firstUse.inventory, 'Enerji İçeceği');
  assert.ok(secondUse.usedItem);
  assert.equal(secondUse.inventory.length, 0);
  assert.ok(secondUse.notice.includes('Tükendi'));

  const emptyUse = useSingleInventoryItem(secondUse.inventory, 'Enerji İçeceği');
  assert.equal(emptyUse.usedItem, null);
});

test('every shop item in worldData has a configured effect', () => {
  for (const place of ENTERABLE_PLACES) {
    if (!place.items) continue;
    for (const item of place.items) {
      const eff = getItemEffect(item.name);
      assert.ok(eff.scoreBonus > 0, `${item.name} should grant scoreBonus`);
      assert.ok(eff.effectLabel.length > 0);
    }
  }
});
