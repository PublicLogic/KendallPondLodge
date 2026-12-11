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

test('review, Ready, ranked preview and Done work without SMS credentials', () => {
  const run = vm.createContext({});
  for (const file of ['Queue.gs', 'Maintenance.gs']) {
    vm.runInContext(readFileSync(new URL('../integrations/maintenance/' + file, import.meta.url), 'utf8'), run);
  }

  const values = new Map();
  const alerts = [];
  const sheets = {};
  let selectedRow = 2;
  const names = [
    'Booking Data', 'Maintenance Intake', 'Maintenance Review', 'Maintenance Status', 'Ranked Maintenance', 'SMS Log',
  ];
  for (const name of names) {
    const rows = [];
    values.set(name, rows);
    sheets[name] = {
      getName: () => name,
      getLastRow: () => rows.findLastIndex(row => row.some(value => value !== '')) + 1,
      getMaxRows: () => 100,
      setFrozenRows() {},
      getRange(top, left, height, width) {
        return {
          getDisplayValues: () => Array.from({ length: height }, (_, index) =>
            Array.from({ length: width }, (_, column) => String(rows[top + index - 1]?.[left + column - 1] ?? ''))),
          setNumberFormat() { return this; },
          setValues(data) {
            data.forEach((row, index) => { rows[top + index - 1] = Array.from(row); });
          },
        };
      },
    };
  }

  const directUrl = 'https://kendallpondlodge.com/calendar/test-token.ics';
  Object.assign(run, {
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ KPL_DIRECT_ICS_URL: directUrl }) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: () => '2026-12-11' },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: name => sheets[name] }),
      getActiveRange: () => ({
        getSheet: () => sheets['Maintenance Review'], getRow: () => selectedRow, getNumRows: () => 1,
      }),
      getUi: () => ({ ButtonSet: { OK: 'ok' }, alert: (...args) => alerts.push(args) }),
      flush() {},
    },
    UrlFetchApp: {
      fetch(url) {
        assert.equal(url, directUrl, 'Only the direct calendar may be fetched during preview');
        return { getResponseCode: () => 200, getContentText: () => [
          'BEGIN:VCALENDAR', 'PRODID:-//PublicLogic//KPL Direct Booking//EN', 'BEGIN:VEVENT',
          'UID:D1@kendallpondlodge.com', 'DTSTART;VALUE=DATE:20261212',
          'DTEND;VALUE=DATE:20261214', 'END:VEVENT', 'END:VCALENDAR',
        ].join('\r\n') };
      },
    },
  });
  run.latestAirbnbExport = () => run.airbnbStays([
    headers, ['AIR1', '12/11/2026', '12/12/2026', 'Confirmed', 'Lodge', ''],
  ], 'Lodge');

  run.refreshMaintenance();
  values.get('Maintenance Intake').push(['case1', '3', 'urgent', '2026-12-14', 'open', 'Inspect water pressure']);
  run.refreshMaintenance();
  assert.deepEqual(values.get('Booking Data').slice(1).map(row => row[0]), ['Airbnb', 'Direct']);
  assert.equal(values.get('Ranked Maintenance').length, 1);
  assert.throws(() => run.markMaintenanceDone(), /Ready/);

  selectedRow = 3;
  run.markMaintenanceReady();
  assert.deepEqual(values.get('Ranked Maintenance')[1].slice(1, 3), ['Airbnb-AIR1-2026-12-12', 'high']);
  run.previewMaintenanceSms();
  assert.match(alerts.at(-1)[1], /Turnover inspection before same-day arrival/);

  selectedRow = 2;
  run.markMaintenanceReady();
  assert.deepEqual(values.get('Ranked Maintenance')[1].slice(-2), ['case1', '3']);
  run.previewMaintenanceSms();
  assert.match(alerts.at(-1)[1], /Case case1/);
  run.markMaintenanceDone();
  run.refreshMaintenance();
  assert.equal(values.get('Maintenance Review')[1][1], 'Done');
  run.previewMaintenanceSms();
  assert.match(alerts.at(-1)[1], /Turnover inspection/);
  assert.equal(values.get('SMS Log').length, 1);

  values.get('Maintenance Intake')[1][1] = '4';
  run.refreshMaintenance();
  assert.equal(values.get('Maintenance Review')[1][1], 'Review');
});
