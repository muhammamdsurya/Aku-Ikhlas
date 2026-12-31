/*
 * Before real use: removes what supabase/demo.sql added, and EVERY transaction, also those made by hand during the demo.
 * Users, divisions, accounts, payees and programs made by hand stay. The audit trail stays too (NF-4).
 * All or nothing. Run it once in the SQL Editor.
 */
do $$
declare
  born constant timestamptz := (select dibuat_pada from public.rekening where nama = 'Bank DKM' and nama_bank = 'Bank Demo');
  people uuid[];
begin
  if born is null then
    raise exception 'Data demo tidak ditemukan.';
  end if;
  people := array(select id from public.pengguna where dibuat_pada = born); -- one transaction, one moment

  truncate public.penerimaan, public.hitung_kotak_infaq, public.pengajuan, public.rincian_pengajuan, public.persetujuan, public.lpj,
    public.rincian_lpj, public.pemindahan_kas, public.alokasi_dana, public.hitung_kas, public.mutasi_kas, public.mutasi_dana,
    public.nomor_urut, public.mutasi_bank_impor, public.rekonsiliasi, public.lampiran, public.notifikasi, public.jurnal,
    public.jurnal_rincian, public.buku_tahunan;

  delete from public.penugasan where id_pengguna = any (people);
  delete from public.rekening where dibuat_pada = born;
  delete from public.program where dibuat_pada = born;
  delete from public.unit where dibuat_pada = born;
  delete from public.penerima_pembayaran where dibuat_pada = born;
  delete from public.kode_otp where id_pengguna = any (people);
  delete from public.perangkat_terverifikasi where id_pengguna = any (people);
  delete from public.sesi_lolos_otp where id_pengguna = any (people);
  delete from public.langganan_notifikasi where id_pengguna = any (people);
  delete from public.pengguna where id = any (people);
  delete from auth.users where id = any (people);
end
$$;
