import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MENU_PHOTO_BY_NAME, MENU_PHOTO_BY_SLUG, menuPhotoFor, productPhoto } from '../src/lib/menu-photos';

// The 16 dishes seeded by prisma/seed.ts — every one must have a real photo.
const SEEDED_MENU = [
  'Classic Beef Burger', 'Chicken Cheese Burger', 'Double Smash Burger',
  'Margherita Pizza', 'BBQ Chicken Pizza', 'Beef Pepperoni Pizza',
  'Chicken Biryani', 'Beef Tehari', 'Egg Fried Rice',
  'Chicken Tikka Kebab', 'Beef Seekh Kebab', 'Grilled Chicken Salad',
  'Soft Drink (Can)', 'Cold Coffee', 'Chocolate Brownie', 'Cheesecake Slice',
];

test('every seeded menu product resolves to a photo via the fallback map', () => {
  assert.equal(Object.keys(MENU_PHOTO_BY_NAME).length, 16);
  for (const name of SEEDED_MENU) {
    const photo = menuPhotoFor(name);
    assert.ok(photo, `no photo mapped for ${name}`);
    assert.match(photo!, /^\/images\/menu\/[a-z0-9-]+\.jpg$/);
  }
});

test('every mapped menu photo file exists in public/images/menu and is a non-trivial JPEG', () => {
  for (const [slug, path] of Object.entries(MENU_PHOTO_BY_SLUG)) {
    const file = join(process.cwd(), 'public', path.replace(/^\//, ''));
    assert.ok(existsSync(file), `missing photo file for ${slug}: ${path}`);
    const buf = statSync(file);
    assert.ok(buf.size > 15_000, `photo for ${slug} suspiciously small (${buf.size} bytes)`);
  }
});

test('productPhoto prefers imageUrl and falls back to the name map', () => {
  assert.equal(productPhoto({ name: 'Chicken Biryani', imageUrl: '/custom.jpg' }), '/custom.jpg');
  assert.equal(productPhoto({ name: 'Chicken Biryani', imageUrl: null }), '/images/menu/chicken-biryani.jpg');
  assert.equal(productPhoto({ name: 'Chicken Biryani' }), '/images/menu/chicken-biryani.jpg');
  assert.equal(productPhoto({ name: 'Unlisted Dish', imageUrl: null }), undefined);
});
