import { criticalPath } from './critical-path';

it('finds the longest chain and the slack of the others', () => {
  const r = criticalPath([{ id: 'd', days: 1, after: ['b', 'c'] }, { id: 'a', days: 2, after: [] }, { id: 'b', days: 5, after: ['a'] }, { id: 'c', days: 1, after: ['a'] }]);
  expect(r.duration).toBe(8);
  expect(['a', 'b', 'd'].every((id) => r.byId.get(id)!.critical)).toBe(true);
  expect(r.byId.get('c')).toMatchObject({ critical: false, slackDays: 4, earlyStart: 2 });
});
