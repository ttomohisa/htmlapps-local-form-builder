'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(process.env.FORM_BUILDER_HTML || path.join(__dirname, '../src/index.template.html'), 'utf8');
function section(from, to) {
  const start = source.indexOf('      ' + from);
  const end = source.indexOf('      ' + to, start + 1);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}
const compare = vm.runInNewContext(section('const FORM_COMPARE_FIELD_KEYS', 'const formComparison') + '\ncompareFormSchemas;');
const nativeResult = (before, after) => JSON.parse(JSON.stringify(compare(before, after)));
const form = (fields, overrides = {}) => ({ schemaVersion: 1, formId: 'sample-form', formVersion: 1, title: 'Local form', description: '', inputMode: 'normal', fields, ...overrides });
const text = (id, overrides = {}) => ({ id, type: 'text', label: id, helper: '', placeholder: '', required: false, defaultValue: '', minLength: null, maxLength: null, ...overrides });
const empty = { form: [], added: [], removed: [], changed: [] };

test('compare is read-only and ignores release identity, version, and file metadata changes', () => {
  const field = Object.freeze(text('field-1'));
  const before = Object.freeze(form(Object.freeze([field]), { formVersion: 1, generator: 'old', outputFilename: 'old', language: 'ja' }));
  const after = Object.freeze(form(Object.freeze([field]), { formVersion: 2, generator: 'new', outputFilename: 'new', language: 'en' }));
  assert.deepEqual(nativeResult(before, after), empty);
  const other = form([field], { formId: 'different-id' });
  assert.equal(compare(before, other), null);
});
test('field insertions/deletions do not look like reordering; duplicate labels remain distinct', () => {
  const a = text('a', { label: 'Same title' }), b = text('b', { label: 'Same title' }), c = text('c'), d = text('d');
  const result = nativeResult(form([a, b, c]), form([d, a, c]));
  assert.deepEqual(result.form, []);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.added.map(row => [row.field.id, row.position]), [['d', 1]]);
  assert.deepEqual(result.removed.map(row => [row.field.id, row.position]), [['b', 2]]);
});
test('real order changes of common fields and authored form metadata appear separately', () => {
  const a = text('a'), b = text('b'), c = text('c');
  const result = nativeResult(form([a, b, c]), form([c, a, b], { title: 'New name', description: 'New instructions', inputMode: 'continuous' }));
  assert.deepEqual(result.form.map(row => row.label), ['formTitle', 'formDescription', 'inputMode', 'compareFieldOrder']);
  assert.deepEqual(result.form[3].before.map(row => row.field.id), ['a', 'b', 'c']);
  assert.deepEqual(result.form[3].after.map(row => row.field.id), ['c', 'a', 'b']);
  assert.deepEqual(result.changed, []);
});
test('type, authored wording/required/defaults, and numeric/text/date/choice settings matter', () => {
  const n = { id: 'n', type: 'number', label: 'Counts', required: false, min: 0, max: 10, step: 1, defaultValue: '1' };
  const date = { id: 'date', type: 'date', label: 'Date', required: false, minDate: '', maxDate: '2026-12-30', defaultValue: '' };
  const a = text('a');
  const result = nativeResult(form([n, date, a]), form([
    { ...n, label: 'Units', required: true, min: 2, max: 8, step: 2, defaultValue: '2' },
    { ...date, minDate: '2026-12-25', maxDate: '2026-12-29' },
    { ...a, type: 'textarea', helper: 'Comments', placeholder: 'Example', minLength: 4, maxLength: 99 }
  ]));
  assert.deepEqual(result.changed.map(entry => entry.properties.map(row => row.label)), [
    ['fieldLabel', 'required', 'defaultValue', 'minValue', 'maxValue', 'stepValue'],
    ['minDate', 'maxDate'],
    ['fieldType', 'helperText', 'placeholder', 'minLength', 'maxLength']
  ]);
});
test('choice addition/removal and true reorder are distinct; checkbox default click order is immaterial', () => {
  const old = { id: 'choices', type: 'checkboxGroup', label: 'Picks', options: ['A', 'B', 'C'], defaultValue: ['C', 'A'], minSelections: 1, maxSelections: 2 };
  const next = { ...old, options: ['D', 'C', 'A'], defaultValue: ['A', 'C'], minSelections: 2, maxSelections: 3 };
  const result = nativeResult(form([old]), form([next]));
  const properties = result.changed[0].properties;
  assert.deepEqual(properties.map(row => row.label), ['minSelections', 'maxSelections', 'compareOptionsRemoved', 'compareOptionsAdded', 'compareOptionsOrder']);
  assert.deepEqual(properties[2].before, ['B']);
  assert.deepEqual(properties[3].after, ['D']);
  assert.deepEqual(properties[4].before, ['A', 'C']);
  assert.deepEqual(properties[4].after, ['C', 'A']);
  assert.deepEqual(nativeResult(form([old]), form([{ ...old, options: ['D', ...old.options] }])).changed[0].properties.map(row => row.label), ['compareOptionsAdded']);
});

test('the shared inactive package reader is strict only for comparison and never mounts parsed HTML', () => {
  const calls = [];
  const context = vm.createContext({
    document: { createElement(tag) {
      assert.equal(tag, 'template');
      return {
        set innerHTML(text) { this.text = text; },
        get content() { return { querySelectorAll: selector => {
          assert.equal(selector, 'script#local-form-schema[type="application/json"]');
          return [{ textContent: this.text }];
        } }; }
      };
    } },
    sanitizeLoadedForm(value, opts) { calls.push(opts.incrementVersion); return value; }
  });
  vm.runInContext(section('function parseGeneratedFormHtml', 'const FORM_COMPARE_FIELD_KEYS'), context);
  const parse = context.parseGeneratedFormHtml;
  const payload = (f, formatVersion = 1) => JSON.stringify({ format: 'browser-kitty-local-form', formatVersion, form: f });
  assert.equal(parse(payload(form([text('a')]))).formVersion, 1);
  assert.equal(parse(payload(form([text('a')])), { compare: true }).formVersion, 1);
  assert.throws(() => parse(payload(form([text('a'), text('a')])), { compare: true }), /invalid stable field ID/);
  assert.throws(() => parse(payload(form([text('')])), { compare: true }), /invalid stable field ID/);
  assert.throws(() => parse(payload(form([text('a')]), 2), { compare: true }), /unsupported form format/);
  assert.doesNotThrow(() => parse(payload(form([text('a'), text('a')]))));
  assert.deepEqual(calls, [true, false, true]);
});
