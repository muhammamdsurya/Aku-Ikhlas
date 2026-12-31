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
| OTP functions write to `email_terkirim` and `jejak_audit` (5.5, T-05) | Both tables are created in T-03, audit triggers stay in T-05 |
| 4.3 has no secret for the Send Email hook | `SEND_EMAIL_HOOK_SECRET` added to Edge Function secrets |
| After a password reset, roles that need OTP | Still pass OTP on a new device |
| `cabut_perangkat` (6.4) only affects roles that use OTP | For a lost staff phone, deactivate the account |
| Changing `pembukuan_terpisah` on an existing unit | Closed, it would move money to another owner. Set when the unit is created |
| Assigning `panitia` | Done from the program page (FR-2.4) |
| Who reads the committee of a program (3.5 says admin and self only) | Also bendahara and the kepala of that division, they manage it (FR-2.4) |
| Who reads `penerima_pembayaran` | Input roles plus ketua and pengawas, because AK-7 lets others see the last four digits |
| Editing used master data | Name and status only. Owner, kind and direction are fixed after creation, the row can be deleted while unused |
| Accounts of `rekening` are edited in `/master` | `/rekening` is for balances and mutations |
| 8.3 shows account balances to staff, but 3.4 hides division accounts from staff of a unit without its own books | Section 3 wins, the balance is hidden |
| `lampiran.sumber` for a transfer proof (6.4) | `pencairan`, with the request as `id_sumber`. A cancelled payout keeps its proof as `pencairan_batal` |
| Order of `rincian_pengajuan` and `rincian_lpj` | Extra column `urutan`, needed to split an overspent LPJ in input order (6.3) |
| `mutasi_dana.id_unit` | Unit of the transaction. Only units with `pembukuan_terpisah` own money, the others count for the division (3.3, UG-2) |
| `alasan_batal` | Also holds the return reason while the row is a draft |
| Category of `titipan` money | The form offers liability categories only, so it never counts as income (FR-6.2) |
| UG-9 for months before a closed month | Refused too, they would change the closed balance |
| Bendahara as requester (6.4) | Still passes kepala first. The skipped bendahara stage keeps its fund check (UG-3) |
| `perlu_ketua` when kepala was skipped but the requester no longer leads the division | Ketua stays required, so at least two people always decide |
| Extra function `batalkan_pengajuan(id, alasan)` | For `draf` and `dikembalikan` by the requester (6.4), and `disetujui` by bendahara |
| Extra function `dana_tersedia(...)` | FR-4.2 needs the figure before sending. It checks the scope of the caller |
| Extra view `saldo_rekening_kini` | Account balances for the payout form and `/rekening`, with `security_invoker` (AR-2) |
| Number of a cancelled payout | Cleared on the request, kept in the ledger text and audit trail, never used again (UG-6) |
| Date of LPJ ledger rows (6.3) | Day of acceptance, the note dates stay on the notes. Closed months therefore never change (UG-9) |
| `penggantian` made from an LPJ (6.3) | Amount and fund are fixed by the LPJ, the text can be edited |
| Bendahara accepts the LPJ of their own advance | Allowed, 6.4 only names the role. Open point for the board |
| Page prefetch of Next.js | Off (`src/components/link.js`). One failed prefetch could leave the opened page empty |
| Prefetch file names of a Windows build | Fixed after the build by `scripts/fix-export.js`. Does nothing on Vercel |
| Extra functions for FR-5.4: `impor_mutasi_bank`, `cocokkan_manual`, `simpan_rekonsiliasi` | 6.4 has no function to load bank rows, match by hand or enter the bank balance |
| Extra view `buku_kas` | Running balance (FR-5.1), with `security_invoker` |
| Extra column `rekonsiliasi.alasan_buka` | Reason of `buka_rekonsiliasi`, kept by the audit trail |
| Reconciliation | Bank accounts and ended months only. A closed month also closes the months before it, so the newest one is opened first |
| Importing a statement twice | Equal rows are skipped, only extra copies are added. Rows of closed months are skipped too |
| Manual match | Needs the same amount, one bank row to one ledger row |
| Allocation inside one account (program to program) | Fund rows only, because no money moves in the bank |
| Proposer of an allocation who is also ketua | Cannot decide it, same idea as AK-6 |
| Cash count | Always today, because it is compared with the balance of that moment. The difference cannot go to a fund that needs a program |
| Funds in the report (FR-6.3) | Opening + in - out + other = closing. "Lainnya" holds opening balances, allocations and cash count differences |
| Account balance with a program filter | Hidden, accounts have no program |
| Notice board (FR-6.5) | `titipan` is one separate line and not part of the closing balance. More than 10 categories are summed up in the last line |
| Open advances (FR-6.4) | As of today, whatever period is chosen |
| Extra function `status_sistem()` | Home of admin (8.3): active users, last backup, quotas. Admin only, no money |
| How cron proves itself to `kirim-notifikasi` and `tugas-harian` | A random secret `rahasia_cron`, made by the migration and kept in Supabase Vault. Nothing to configure except the project address `alamat_proyek` |
| Extra functions for T-11: `simpan_langganan`, `hapus_langganan`, `ambil_notifikasi`, `tugas_harian`, `panggil_fungsi`, `kabari_harian`, `cek_rahasia_cron` | 6.4 names only `catat_kejadian` and `catat_gagal_masuk`. Only the first two can be called by users |
| Push address of a phone | Only known push services (Google, Mozilla, Apple, Microsoft), because the server posts to it |
| 80 mails "in a day" (FR-7.6) | Rolling 24 hours, OTP included. Waiting mails are dropped after a day |
| Push that fails | Not repeated, the list in the app keeps it. Mail is tried again every minute |
| LPJ reminder when the requester left the division | Goes to the head of the division (AK-3) |
| Numbers in push texts (FR-7.7) | 7 digits or more in the free text are replaced by `***` |
| `catat_gagal_masuk` | Extra limit of 100 records per minute for all emails, so nobody can fill the free database |
| Export log (FR-7.2) | Every PDF and Excel with data, kwitansi and bukti kas included. File name only |
| Sign-in log (FR-7.2) | One entry per session. A page left too early sends it again, the database keeps the first |
| VAPID public key | Edge Functions derive it from `VAPID_PRIVATE_KEY`, so it is not set twice |
| Offline use (PW-3) | Name, role and form choices (names only, no money) are kept in `localStorage` and removed with the session |
| Drafts on a phone | Not encrypted. The app shows a draft only to the user who made it, and only that user's Keluar deletes it |
| Keluar without internet | Removes the session from the phone. The server forgets it when the token expires |
| Buttons that wait for the internet (PW-4) | Also cancelling, returning and closing a month, because they change decided money |
| UT-34, searching `sb_secret` in the build | One hit is allowed: supabase-js holds the bare prefix to tell key types apart. The test looks for real keys instead |
| Backup of Storage | S3 access key of Storage instead of the Supabase secret key, because it cannot open the database |
| Backup format | Rows only (`pg_dump --data-only`), the structure comes from the migrations. rclone encrypts names and contents |
| Photos in the backup | Only new ones are copied each night, because free egress is limited. They are never deleted |
| Monthly backups | The last good backup of each month |
| Google Drive access | `drive.file`, so the job sees only its own files |
| `catat_cadangan(berhasil)` | Extra function for `lapor-cadangan`, not callable by users |
| Security headers | `vercel.json`, used by the screen tests too |
| App name (2026-12-30, user) | Aku-Ikhlas. "Yayasan Al-Ikhlas" stays the name of the foundation on reports |
| Reset code length | The reset form takes 6 to 10 digits, because Supabase Auth sets that length. The sign-in OTP is our own and stays 6 |
| Division code (user) | Made from the name when a division is added, never changed by a rename, because `UMU` carries the rights of the secretary |
| Report period (user) | Any month or any year. The yearly report also has a table per month |
| Dashboard (user) | Outside the PRD. `arus_bulanan` uses the scope and the rules of `laporan_ringkas`: no titipan and no saldo awal in the totals. Open to every role with a report |
| Turning on notifications | Three tries on `AbortError`. A new Chrome needed 25 to 34 seconds for its first registration at Google |
| Roles (2026-12-31, user) | All 9 stay. They match the board of a foundation (Pembina, Pengawas, Pengurus), its divisions and committees, plus Admin |
| Name of the notice board report (user) | "Laporan keuangan", because the foundation is more than a mosque |
| Header (user) | Name and role of the signed-in user next to the division on every page. The home title is "Beranda" |
| Side menu on a laptop (user) | Can shrink to icons. The choice stays on that browser |
| Modul 10 started before the rest of Tahap 2 (user) | Simple accounting for the whole foundation. Not included: budget, asset register, student bills, payroll, tax |
| Automatic journals | Not stored. The view `baris_jurnal` derives them from the ledger, so both can never differ |
| Fixed accounts of the automatic journal | Column `akun.kunci`. Code and name can change, group and status cannot |
| Advances and unknown receipts | Wait on 1201 and 2101 until the LPJ or the fund is known, the same rule as UG-1 |
| Money of a `titipan` fund | Always a liability, never income |
| Opening balance and allocations | Go to net assets (3101 or 3102 by the kind of fund), not to income |
| Cash count differences | 4199 when over, 5199 when short |
| New accounts 1301, 1401, 1402, 2201, 5106 | Proposal like A-7, for receivables, fixed assets, depreciation and debts. An accountant should check them |
| Adjusting journals | Bendahara only. Cash, bank, advances, unknown receipts and titipan are refused, they follow the transactions. Corrections are a reversal dated today |
| Closing a year | Bendahara closes a finished year, Ketua opens the last closed one with a reason. It locks every date up to 31 December. No closing entries, the reports start income and expense at 0 on 1 January |
| Closing with open points | Only receipts that wait for verification stop it. Missing bank reconciliations and open advances are shown |
| Layout of the ISAK 335 reports | Follows the accounts in `/master`: name, code and group. Assets and liabilities are not split into current and non-current |
| Donated goods | Not in the figures (6.3), said so in the notes of the report. Bendahara can add a journal |
| Who reads accounting | Bendahara, Ketua and Pengawas everything, Kepala and Sekretaris their division, Pembina the combined report only (A-6) |
| Debit and kredit (UI-7) | Only on `/akuntansi`, which staff cannot open |
| Demo data online (PRD 11) | The owner asked for it on the real project while it had no transactions. `bersihkan-demo.sql` removes it before real use, the audit trail stays |
