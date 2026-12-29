import { definitionError, recordError, valueError, withDefaults, type FieldDef } from './fields';

const f = (type: string, extra: Partial<FieldDef> = {}): FieldDef => ({ key: 'k', label: 'K', type, ...extra });

describe('custom field engine', () => {
  it.each([
    ['TEXT', 'a', 5], ['NUMBER', 0, '0'], ['BOOLEAN', false, 'false'], ['DATE', '2026-02-28', '2026-02-30'], ['DATETIME', '2026-02-28T09:30', '2026-02-28'],
    ['EMAIL', 'a@b.co', 'a@b'], ['PHONE', '+91 98765 43210', 'call me'], ['URL', 'https://example.com', 'javascript:alert(1)'],
  ])('%s accepts a fitting value and refuses another', (type, good, bad) => {
    expect(valueError(f(type), good)).toBeNull();
    expect(valueError(f(type), bad)).not.toBeNull();
  });

  it('keeps choices to the options offered', () => {
    const one = f('SELECT', { options: ['Gold', 'Silver'] }); const many = f('MULTISELECT', { options: ['A', 'B'] });
    expect(valueError(one, 'Gold')).toBeNull();
    expect(valueError(one, 'Bronze')).toMatch(/one of/);
    expect(valueError(many, ['A', 'B'])).toBeNull();
    for (const bad of [['C'], ['A', 'A'], 'A']) expect(valueError(many, bad)).not.toBeNull();
  });

  it('requires a conditional field only while its condition holds', () => {
    const defs = [f('BOOLEAN', { key: 'vip' }), f('TEXT', { key: 'manager', label: 'Manager', required: true, showWhen: { key: 'vip', equals: 'true' } })];
    expect(recordError(defs, { vip: false }, true)).toBeNull();
    expect(recordError(defs, { vip: true }, true)).toMatch(/Manager.*required/);
    expect(recordError(defs, { vip: true, manager: 'Asha' }, true)).toBeNull();
    expect(recordError(defs, { other: 1 }, true)).toMatch(/Unknown/);
  });

  it('fills defaults without overriding what was sent', () => {
    const defs = [f('TEXT', { key: 'a', defaultValue: 'x' }), f('BOOLEAN', { key: 'b', defaultValue: false })];
    expect(withDefaults(defs, undefined)).toEqual({ a: 'x', b: false });
    expect(withDefaults(defs, { a: 'mine', b: true })).toEqual({ a: 'mine', b: true });
  });

  it('refuses definitions that cannot work', () => {
    const tier = f('SELECT', { key: 'tier', options: ['Gold'] });
    expect(definitionError(f('SELECT'), [])).toMatch(/option/);
    expect(definitionError(f('TEXT', { options: ['a'] }), [])).toMatch(/dropdown/);
    expect(definitionError(f('NUMBER', { defaultValue: 'ten' }), [])).toMatch(/default/);
    expect(definitionError(f('TEXT', { showWhen: { key: 'nope', equals: 'x' } }), [tier])).toMatch(/unknown field/);
    expect(definitionError(f('TEXT', { showWhen: { key: 'tier', equals: 'Lead' } }), [tier])).toMatch(/not a value/);
    expect(definitionError(f('TEXT', { showWhen: { key: 'tier', equals: 'Gold' } }), [tier])).toBeNull();
  });
});
