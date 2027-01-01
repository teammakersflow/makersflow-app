import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const base = existsSync('artifacts/mobile') ? 'artifacts/mobile' : '.';
const read = (p: string) => readFileSync(`${base}/${p}`, 'utf8');

test('home courses keep the Play product ID', () => {
  assert.match(read('repositories/homeRepository.ts'), /playProductId: typeof c\.play_product_id === 'string'/);
});

test('price cache batches and only runs when Play Billing is on', () => {
  const src = read('lib/playPriceCache.ts');
  assert.match(src, /isPlayBillingEnabled\(\) && productId/);
  assert.match(src, /loadCoursePrices\(ids\)/);
});

test('course card shows the Play price, else Free/Premium', () => {
  const src = read('components/CourseCard.tsx');
  assert.match(src, /usePlayPrice\(/);
  assert.equal((src.match(/!course\.isFree && playPrice \? playPrice : coursePriceLabel\(course\)/g) || []).length, 2);
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /website/i);
});

test('Courses tab and Search keep the Play product ID', () => {
  assert.match(read('repositories/coursesRepository.ts'), /playProductId: typeof c\.play_product_id === 'string'/);
  assert.equal((read('app/(tabs)/search.tsx').match(/playProductId: typeof c\.play_product_id === 'string'/g) || []).length, 2);
});

test('fetchAllCourses keeps play_product_id', () => {
  const src = read('services/courseDataProvider.ts');
  assert.equal((src.match(/play_product_id: typeof (raw|c)\.play_product_id === 'string'/g) || []).length, 2);
});
