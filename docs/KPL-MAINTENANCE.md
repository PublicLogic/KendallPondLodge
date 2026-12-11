# KPL booking and maintenance workflow

The Lodge owner desk can link to a private Google Sheet. Its bound Apps Script pulls a full Airbnb reservations CSV from Drive and the existing KPL direct booking calendar. Refresh rebuilds the two derived tabs from the current sources. Maintenance Intake and SMS Log retain their records.

## Set up the owner workspace

1. Use the dedicated **KPL Maintenance Queue** workbook. Keep editing access to owners trusted with provider credentials and operational records. In **Extensions → Apps Script**, add `Queue.gs` and `Maintenance.gs` from `integrations/maintenance/`. Save and reopen the workbook. The **KPL Maintenance** menu appears on desktop.
2. In Apps Script **Project Settings → Script properties**, set the properties below. Use the workbook owner's existing Google access to the Drive export folder.
3. Drop a fresh, full Airbnb **reservations** export covering current and upcoming Lodge stays into that folder. The connected Airbnb availability feed is iCal. The spreadsheet uses the newest CSV uploaded to Drive as its authoritative snapshot. Keep unrelated CSVs out of the export folder. Refresh fails if the snapshot is older than seven days.
4. Refresh the workbook and compare arrivals, departures and cancelled stays against the actual Airbnb export and KPL bookings before using it operationally. Required CSV columns are confirmation code, check-in, checkout, reservation status and listing name. The parser accepts common header aliases and US or ISO dates. Verify your actual export format before enabling dispatch.
5. Set `KPL_MAINTENANCE_SHEET_URL` on the KPL site to the workbook's canonical `https://docs.google.com/spreadsheets/d/<id>/edit` URL. The link appears on the protected Today page with that configuration.

| Script property | Value |
| --- | --- |
| `AIRBNB_EXPORT_FOLDER_ID` | Drive folder ID for full reservation CSV snapshots |
| `AIRBNB_LISTING_NAME` | Exact Lodge listing name in the export |
| `KPL_DIRECT_ICS_URL` | Existing private `https://kendallpondlodge.com/calendar/<token>.ics` URL |
| `MAINTENANCE_SMS_TO` | Approved maintenance recipient in international format |
| `TWILIO_FROM` | Authorized Twilio SMS number in international format |
| `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` | Credentials for the authorized sender |

## Review and dispatch

- **Booking Data** keeps the booking channel, reservation reference and stay dates. Guest names, contact details and financial columns are excluded.
- For work received through FormKey, attach the exact version to its CaseSpace case in PuddleJumper. Enter the case ID, FormKey version, priority (`urgent`, `high`, or `routine`), due date (`YYYY-MM-DD`), state (`open` or `closed`), and a staff-safe instruction in **Maintenance Intake**. This is an owner-entered handoff. PJ remains the record for the form and case. Keep guest details and door codes out of instructions.
- **Maintenance Review** lists compiled tasks. Select a row and use **KPL Maintenance → Mark selected review task Ready** to include it in the ranking. A change to the reviewed details sends a Ready task back to Review.
- **Ranked Maintenance** includes Ready tasks and puts urgent work first, followed by overdue work, high priority work and routine work. Within each group the earliest deadline comes first. A checkout with a same-day arrival across either booking channel creates a high-priority turnover inspection.
- **Preview SMS for highest-ranked unsent task** recalculates from both booking sources and shows the exact message without SMS credentials. To dispatch, use the separate **Send maintenance SMS after confirmation** action. It requires the configured sender and recipient, displays the message and the last four digits of the recipient, and rechecks the message and FormKey version after confirmation.
- After the work is complete, select its Ready row in **Maintenance Review** and run **Mark selected review task Done**. This removes it from ranking and SMS preview on refresh. **Maintenance Status** records both transitions. A Done case returns to Review when its FormKey version changes.
- **SMS Log** records each attempt before dispatch. Provider acceptance records the message SID. When an attempt remains **Pending verification**, reconcile it against Twilio before clearing the attempt for retry. Protect the derived tabs and SMS Log from manual edits during normal operation.

The menu refresh and send actions are owner-initiated. A live preview requires a real export and the private KPL calendar URL. Dispatch also requires SMS configuration.
