# Decisions

Answers and readings that PRD.md does not state.

## Confirmed by the user, 30 Dec 2026

| Topic | Decision | Applies to |
| --- | --- | --- |
| Reversal date | Cancellations and `tetapkan_penerimaan` are booked on the day of the action, not the original date | T-06 to T-09 |
| Approved but unused request | Bendahara may move `disetujui` to `dibatalkan`. Reason required, audited | T-07 |
| `saldo_awal` | Not income. `id_kategori` may be empty, reports show it on its own line | T-05, T-10 |
| Code language | English code and comments. Names fixed by the PRD stay Indonesian | All |
| Hosting | Local Supabase for development, Supabase Cloud for production | T-13 |

## PRD gaps, current reading

| Gap | Reading |
| --- | --- |
| Menu "Transaksi" (8.3) has no route in 8.4 | Opens `/penerimaan` |
| T-02 needs `program_panitia()` before `program` exists (T-04) | Works on `penugasan` now, T-04 adds the closed program rule |
| OTP functions write to `email_terkirim` and `jejak_audit` (5.5, T-05) | Both tables are created in T-03, audit triggers stay in T-05 |
| 4.3 has no secret for the Send Email hook | `SEND_EMAIL_HOOK_SECRET` added to Edge Function secrets |
| After a password reset, roles that need OTP | Still pass OTP on a new device |
| `cabut_perangkat` (6.4) only affects roles that use OTP | For a lost staff phone, deactivate the account |
| Changing `pembukuan_terpisah` on an existing unit | Closed, it would move money to another owner. Set when the unit is created |
| Assigning `panitia` | Done from the program page (FR-2.4) in T-04 |
| 8.3 shows account balances to staff, but 3.4 hides division accounts from staff of a unit without its own books | Section 3 wins, the balance is hidden |
