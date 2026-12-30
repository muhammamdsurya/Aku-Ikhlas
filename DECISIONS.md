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
| 8.3 shows account balances to staff, but 3.4 hides division accounts from staff of a unit without its own books | Section 3 wins, the balance is hidden |
