import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const context = vm.createContext({});
for (const file of ['Queue.gs', 'Maintenance.gs']) {
  const url = new URL('../integrations/maintenance/' + file, import.meta.url);
  vm.runInContext(readFileSync(url, 'utf8'), context);
}
const { airbnbStays, directStays, maintenanceQueue } = context;
const plain = value => JSON.parse(JSON.stringify(value));
const headers = ['Confirmation code', 'Start date', 'End date', 'Status', 'Listing', 'Guest name'];

test('Airbnb parser scopes the listing, ignores canceled stays and excludes guest fields', () => {
  const stay = ['AIR1', '12/11/2026', '12/12/2026', 'Confirmed', 'Lodge', 'Example Guest'];
  assert.deepEqual(plain(airbnbStays([
    headers, stay, stay, ['AIR2', '', '', 'Canceled', 'Lodge'], ['', '', '', 'Confirmed', 'Other'],
  ], 'Lodge')), [{ source: 'Airbnb', id: 'AIR1', arrival: '2026-12-11', departure: '2026-12-12' }]);
  assert.throws(() => airbnbStays([headers, stay, ['AIR1', '', '', 'Canceled', 'Lodge']], 'Lodge'), /Conflicting/);
  assert.throws(() => airbnbStays([headers, ['AIR1', '2/30/2026', '3/2/2026', 'Confirmed', 'Lodge']], 'Lodge'), /Invalid calendar date/);
});

test('ranking combines direct and Airbnb dates and carries case evidence', () => {
  const direct = directStays([
    'BEGIN:VCALENDAR', 'PRODID:-//PublicLogic//KPL Direct Booking//EN', 'BEGIN:VEVENT',
    'UID:D1@kendallpondlodge.com', 'DTSTART;VALUE=DATE:20261212',
    'DTEND;VALUE=DATE:20261214', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n'));
  const tasks = plain(maintenanceQueue([
    { source: 'Airbnb', id: 'AIR1', arrival: '2026-12-11', departure: '2026-12-12' },
    ...direct,
  ], [
    ['case1', '3', 'urgent', '2026-12-14', 'open', 'Inspect water pressure'],
    ['case2', '1', 'routine', '2026-12-10', 'open', 'Check porch light'],
    ['case3', '1', 'urgent', '2026-12-11', 'closed', 'Check outlet'],
  ], '2026-12-11'));
  assert.deepEqual(tasks.map(task => task.id), ['Case-case1', 'Case-case2', 'Airbnb-AIR1-2026-12-12', 'Direct-D1-2026-12-14']);
  assert.equal(tasks[0].version, '3');
  assert.equal(tasks[2].priority, 'high');
});
