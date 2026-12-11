const priorities = ['urgent', 'high', 'routine'];

function isoDay(value) {
  const raw = String(value).trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const day = us ? [us[3], us[1].padStart(2, '0'), us[2].padStart(2, '0')].join('-') : raw;
  const stamp = Date.parse(day + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(stamp) ||
      new Date(stamp).toISOString().slice(0, 10) !== day) throw new Error('Invalid calendar date.');
  return day;
}

function airbnbStays(rows, listing) {
  const headers = (rows[0] || []).map(cell => cell.replace(/^\uFEFF/, '').trim().toLowerCase());
  const column = (...names) => headers.findIndex(header => names.includes(header));
  const indexes = [
    column('confirmation code', 'reservation code'),
    column('start date', 'check-in', 'check-in date', 'check in'),
    column('end date', 'checkout', 'check-out', 'checkout date', 'check out'),
    column('status', 'reservation status'),
    column('listing', 'listing name'),
  ];
  if (indexes.includes(-1)) throw new Error('Airbnb reservation CSV is missing required columns.');
  const stays = new Map();
  const inactive = new Set();
  for (const row of rows.slice(1)) {
    if (row.every(cell => !cell.trim())) continue;
    const [id, start, end, state, name] = indexes.map(index => row[index]?.trim() ?? '');
    if (!name || !state) throw new Error('Airbnb row is missing its listing or status.');
    if (name !== listing) continue;
    if (['canceled', 'cancelled', 'declined', 'expired', 'pending', 'awaiting payment'].includes(state.toLowerCase())) {
      inactive.add(id);
      continue;
    }
    if (!['confirmed', 'accepted', 'completed', 'past guest', 'checked in', 'checked out'].includes(state.toLowerCase()))
      throw new Error('Unsupported Airbnb reservation status.');
    const stay = stayRecord('Airbnb', id, isoDay(start), isoDay(end));
    if (stays.has(id) && JSON.stringify(stays.get(id)) !== JSON.stringify(stay))
      throw new Error('Conflicting Airbnb reservation rows.');
    stays.set(id, stay);
  }
  if ([...inactive].some(id => stays.has(id))) throw new Error('Conflicting Airbnb reservation statuses.');
  return [...stays.values()];
}

function stayRecord(source, id, arrival, departure) {
  if (!/^[A-Za-z0-9-]{1,100}$/.test(id) || departure <= arrival)
    throw new Error('Invalid reservation reference or stay dates.');
  return { source, id, arrival, departure };
}

function directStays(ics) {
  if (!ics.startsWith('BEGIN:VCALENDAR') || !ics.trimEnd().endsWith('END:VCALENDAR') ||
      !ics.includes('PRODID:-//PublicLogic//KPL Direct Booking//EN')) throw new Error('Invalid KPL direct booking feed.');
  const field = (event, name) => event.split(/\r?\n/).find(line => line.startsWith(name))?.slice(name.length) ?? '';
  const day = date => isoDay(date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'));
  return [...ics.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)\r?\nEND:VEVENT/g)].map(([, event]) =>
    stayRecord('Direct', field(event, 'UID:').replace(/@kendallpondlodge\.com$/, ''),
      day(field(event, 'DTSTART;VALUE=DATE:')), day(field(event, 'DTEND;VALUE=DATE:'))));
}

function maintenanceQueue(stays, intake, today, recordedIds = new Set()) {
  const arrivals = new Set(stays.map(stay => stay.arrival));
  const tasks = stays.map(stay => ({
    id: stay.source + '-' + stay.id + '-' + stay.departure,
    priority: arrivals.has(stay.departure) ? 'high' : 'routine',
    due: stay.departure,
    instruction: arrivals.has(stay.departure) ? 'Turnover inspection before same-day arrival' : 'Post-checkout property inspection',
    caseId: '', version: '',
  })).filter(task => task.due >= today || recordedIds.has(task.id));
  const caseIds = new Set();
  for (const row of intake) {
    if (row.every(cell => !cell.trim())) continue;
    const [caseId, version, priority, deadline, state, instruction] = row.map(cell => cell.trim());
    if (state === 'closed') continue;
    if (state !== 'open' || !/^[A-Za-z0-9_-]{1,100}$/.test(caseId) ||
        !version || !priorities.includes(priority) || !instruction || instruction.length > 240)
      throw new Error('Maintenance Intake contains an incomplete or invalid open case.');
    if (caseIds.has(caseId)) throw new Error('Duplicate open maintenance case.');
    caseIds.add(caseId);
    tasks.push({ id: 'Case-' + caseId, priority, due: isoDay(deadline), instruction, caseId, version });
  }
  return tasks.sort((a, b) => {
    const order = task => task.priority === 'urgent' ? 0 : task.due < today ? 1 : task.priority === 'high' ? 2 : 3;
    return order(a) - order(b) || a.due.localeCompare(b.due) || a.id.localeCompare(b.id);
  });
}
