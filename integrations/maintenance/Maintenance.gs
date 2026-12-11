const sheetHeaders = {
  'Booking Data': ['Source', 'Reservation reference', 'Arrival', 'Departure'],
  'Maintenance Intake': ['CaseSpace ID', 'FormKey version', 'Priority', 'Due date', 'State', 'Staff-safe instruction'],
  'Maintenance Review': ['Task ID', 'State', 'Priority', 'Due date', 'Instruction', 'CaseSpace ID', 'FormKey version'],
  'Maintenance Status': ['Task ID', 'State', 'Reviewed details', 'FormKey version', 'Recorded at'],
  'Ranked Maintenance': ['Rank', 'Task ID', 'Priority', 'Due date', 'Instruction', 'CaseSpace ID', 'FormKey version'],
  'SMS Log': ['Task ID', 'State', 'Recorded at', 'Provider reference'],
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('KPL Maintenance')
    .addItem('Refresh booking data and ranking', 'refreshMaintenance')
    .addItem('Mark selected review task Ready', 'markMaintenanceReady')
    .addItem('Mark selected review task Done', 'markMaintenanceDone')
    .addItem('Preview SMS for highest-ranked unsent task', 'previewMaintenanceSms')
    .addItem('Send maintenance SMS after confirmation', 'sendMaintenanceSms')
    .addToUi();
}

function withMaintenanceLock(run) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return run(); }
  finally { lock.releaseLock(); }
}

function getMaintenanceSheets() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return Object.fromEntries(Object.entries(sheetHeaders).map(([name, headers]) => {
    const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
    const header = sheet.getRange(1, 1, 1, headers.length);
    if (!sheet.getLastRow()) {
      header.setValues([headers]);
      sheet.setFrozenRows(1);
    } else if (header.getDisplayValues()[0].some((value, index) => value !== headers[index])) {
      throw new Error('Unexpected columns in ' + name + '.');
    }
    return [name, sheet];
  }));
}

function sheetRows(sheet, width) {
  const length = sheet.getLastRow() - 1;
  return length ? sheet.getRange(2, 1, length, width).getDisplayValues() : [];
}

function replaceSheetRows(sheet, rows, width) {
  const size = Math.max(sheet.getLastRow() - 1, rows.length);
  if (!size) return;
  const extra = size + 1 - sheet.getMaxRows();
  if (extra > 0) sheet.insertRowsAfter(sheet.getMaxRows(), extra);
  const safe = rows.map(row => row.map(value =>
    typeof value === 'string' && /^[=+@'-]/.test(value) ? "'" + value : value));
  while (safe.length < size) safe.push(Array(width).fill(''));
  sheet.getRange(2, 1, size, width).setNumberFormat('@').setValues(safe);
}

function latestAirbnbExport(settings) {
  if (!settings.AIRBNB_EXPORT_FOLDER_ID || !settings.AIRBNB_LISTING_NAME)
    throw new Error('Configure the Drive export folder and exact Airbnb listing name.');
  const files = DriveApp.getFolderById(settings.AIRBNB_EXPORT_FOLDER_ID).getFiles();
  let latest;
  let tied = false;
  while (files.hasNext()) {
    const file = files.next();
    if (!/\.csv$/i.test(file.getName())) continue;
    if (!latest || file.getDateCreated() > latest.getDateCreated()) {
      latest = file;
      tied = false;
    } else if (file.getDateCreated().getTime() === latest.getDateCreated().getTime()) {
      tied = true;
    }
  }
  if (tied) throw new Error('Two latest Airbnb exports have the same creation time.');
  if (!latest || latest.getSize() > 2000000) throw new Error('A readable Airbnb CSV export is required.');
  if (Date.now() - latest.getDateCreated().getTime() > 7 * 86400000)
    throw new Error('Airbnb CSV is more than seven days old. Add a fresh full export.');
  return airbnbStays(Utilities.parseCsv(latest.getBlob().getDataAsString('UTF-8')), settings.AIRBNB_LISTING_NAME);
}

function maintenanceFetch(url, options) {
  try { return UrlFetchApp.fetch(url, options); }
  catch { throw new Error('Connection failed. For an SMS attempt, reconcile the SMS Log with the provider.'); }
}

function compileMaintenance(settings, sheets) {
  const today = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');
  const url = settings.KPL_DIRECT_ICS_URL || '';
  if (!/^https:\/\/kendallpondlodge\.com\/calendar\/[\w-]+\.ics$/.test(url))
    throw new Error('Configure the private KPL direct booking calendar URL.');
  const airbnb = latestAirbnbExport(settings);
  const response = maintenanceFetch(url, { followRedirects: false, muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw new Error('KPL direct booking feed unavailable.');
  const stays = [...airbnb, ...directStays(response.getContentText())];
  const status = new Map(sheetRows(sheets['Maintenance Status'], 5).map(row => [row[0], row]));
  const tasks = maintenanceQueue(stays, sheetRows(sheets['Maintenance Intake'], 6), today, new Set(status.keys()))
    .map(task => ({ ...task, state: maintenanceTaskState(task, status.get(task.id)) }));
  return { stays, tasks };
}

function maintenanceTaskDetails(task) {
  return [task.priority, task.due, task.instruction, task.caseId, task.version];
}

function maintenanceTaskState(task, record) {
  if (record?.[1] === 'Done' && record[3] === task.version) return 'Done';
  if (record?.[1] === 'Ready' && record[2] === JSON.stringify(maintenanceTaskDetails(task))) return 'Ready';
  return 'Review';
}

function writeMaintenanceViews(sheets, { stays, tasks }) {
  replaceSheetRows(sheets['Booking Data'], stays.map(stay => [stay.source, stay.id, stay.arrival, stay.departure]), 4);
  replaceSheetRows(sheets['Maintenance Review'], tasks.map(task =>
    [task.id, task.state, ...maintenanceTaskDetails(task)]), 7);
  replaceSheetRows(sheets['Ranked Maintenance'], tasks.filter(task => task.state === 'Ready').map((task, index) =>
    [index + 1, task.id, ...maintenanceTaskDetails(task)]), 7);
  SpreadsheetApp.flush();
}

function refreshMaintenance() {
  const settings = PropertiesService.getScriptProperties().getProperties();
  withMaintenanceLock(() => {
    const sheets = getMaintenanceSheets();
    writeMaintenanceViews(sheets, compileMaintenance(settings, sheets));
  });
}

function markMaintenanceReady() {
  markMaintenanceTask('Review', 'Ready');
}

function markMaintenanceDone() {
  markMaintenanceTask('Ready', 'Done');
}

function markMaintenanceTask(from, to) {
  const selection = SpreadsheetApp.getActiveRange();
  if (!selection || selection.getSheet().getName() !== 'Maintenance Review' ||
      selection.getRow() < 2 || selection.getNumRows() !== 1)
    throw new Error('Select one task row in Maintenance Review.');
  const [id, state, ...details] = selection.getSheet().getRange(selection.getRow(), 1, 1, 7).getDisplayValues()[0];
  if (!id || state !== from) throw new Error('Select a task marked ' + from + '.');
  const reviewed = JSON.stringify(details);
  const settings = PropertiesService.getScriptProperties().getProperties();
  withMaintenanceLock(() => {
    const sheets = getMaintenanceSheets();
    const compiled = compileMaintenance(settings, sheets);
    const task = compiled.tasks.find(candidate => candidate.id === id);
    if (!task || task.state !== from || JSON.stringify(maintenanceTaskDetails(task)) !== reviewed)
      throw new Error('The task changed. Refresh Maintenance Review before marking it.');
    const status = sheets['Maintenance Status'];
    const row = status.getLastRow() + 1;
    if (row > status.getMaxRows()) status.insertRowsAfter(status.getMaxRows(), 1);
    const version = /^[=+@'-]/.test(task.version) ? "'" + task.version : task.version;
    status.getRange(row, 1, 1, 5).setNumberFormat('@')
      .setValues([[id, to, reviewed, version, new Date().toISOString()]]);
    task.state = to;
    writeMaintenanceViews(sheets, compiled);
  });
}

function nextMaintenanceSms(settings, sheets) {
  const { tasks } = compileMaintenance(settings, sheets);
  const attempted = new Set(sheetRows(sheets['SMS Log'], 4).map(row => row[0]));
  const task = tasks.find(candidate => candidate.state === 'Ready' && !attempted.has(candidate.id));
  if (!task) return null;
  return {
    id: task.id,
    version: task.version,
    text: 'Kendall Pond Lodge maintenance\n' + task.priority.toUpperCase() + ' · Due ' + task.due +
      '\n' + task.instruction + (task.caseId ? '\nCase ' + task.caseId : ''),
  };
}

function previewMaintenanceSms() {
  const settings = PropertiesService.getScriptProperties().getProperties();
  const preview = withMaintenanceLock(() => nextMaintenanceSms(settings, getMaintenanceSheets()));
  const ui = SpreadsheetApp.getUi();
  if (!preview) {
    ui.alert('No Ready tasks awaiting SMS.');
    return;
  }
  ui.alert('Maintenance SMS preview', preview.text, ui.ButtonSet.OK);
}

function sendMaintenanceSms() {
  const settings = PropertiesService.getScriptProperties().getProperties();
  const { MAINTENANCE_SMS_TO: to, TWILIO_FROM: from, TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token } = settings;
  if (!/^\+[1-9]\d{7,14}$/.test(to || '') || !/^\+[1-9]\d{7,14}$/.test(from || '') ||
      !/^AC[\da-f]{32}$/i.test(account || '') || !token) throw new Error('Configure the maintenance SMS sender and recipient.');
  const ui = SpreadsheetApp.getUi();
  const preview = withMaintenanceLock(() => nextMaintenanceSms(settings, getMaintenanceSheets()));
  if (!preview) {
    ui.alert('No unsent maintenance tasks.');
    return;
  }
  if (ui.alert('Send maintenance SMS to number ending in ' + to.slice(-4) + '?', preview.text, ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  withMaintenanceLock(() => {
    const sheets = getMaintenanceSheets();
    const currentSettings = PropertiesService.getScriptProperties().getProperties();
    if (Object.keys(settings).length !== Object.keys(currentSettings).length ||
        Object.keys(settings).some(key => settings[key] !== currentSettings[key]))
      throw new Error('Settings changed. Preview the message again.');
    const current = nextMaintenanceSms(currentSettings, sheets);
    if (current?.id !== preview.id || current.version !== preview.version || current.text !== preview.text)
      throw new Error('The next message changed. Preview it again.');
    const log = sheets['SMS Log'];
    log.appendRow([current.id, 'Pending verification', new Date(), '']);
    SpreadsheetApp.flush();
    const row = log.getLastRow();
    const response = maintenanceFetch('https://api.twilio.com/2010-04-01/Accounts/' + account + '/Messages.json', {
      method: 'post',
      followRedirects: false,
      muteHttpExceptions: true,
      headers: { Authorization: 'Basic ' + Utilities.base64Encode(account + ':' + token) },
      payload: { To: to, From: from, Body: current.text },
    });
    if (response.getResponseCode() !== 201) throw new Error('SMS acceptance was not verified. Check the provider before retrying.');
    const receipt = JSON.parse(response.getContentText());
    if (!/^SM[\da-f]{32}$/i.test(receipt.sid || '')) throw new Error('SMS receipt unavailable. Check the provider before retrying.');
    log.getRange(row, 2, 1, 3).setValues([['Provider accepted', new Date(), receipt.sid]]);
    SpreadsheetApp.flush();
  });
  ui.alert('SMS accepted by the provider. Check SMS Log for the receipt.');
}
