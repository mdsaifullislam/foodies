import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, toCsv } from '../src/lib/csv';

test('csv: normal values are quoted exactly as before', () => {
  assert.equal(csvCell('Chicken Biryani'), '"Chicken Biryani"');
  assert.equal(csvCell(1250.5), '"1250.5"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(undefined), '""');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
});

test('csv: formula-leading strings are neutralised with an apostrophe', () => {
  for (const v of ['=2+2', '+2+2', '-2+2', '@SUM(A1:A2)', '\t=2+2', '\r=2+2']) {
    assert.equal(csvCell(v), `"'${v}"`, `expected ${JSON.stringify(v)} to be prefixed`);
  }
});

test('csv: negative numbers stay numeric, mid-string signs untouched', () => {
  assert.equal(csvCell(-42), '"-42"');
  assert.equal(csvCell('a=b'), '"a=b"');
  assert.equal(csvCell(''), '""');
});

test('csv: toCsv keeps header, row order and quoting', () => {
  assert.equal(toCsv([]), '');
  assert.equal(
    toCsv([{ name: '=HYPERLINK("http://x")', qty: 3 }, { name: 'Burger', qty: -1 }]),
    'name,qty\n"\'=HYPERLINK(""http://x"")","3"\n"Burger","-1"',
  );
});
