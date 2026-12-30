/** Columns of one request, shared by the detail page and the queue. */
export const REQUEST_COLUMNS = `id, jenis, keperluan, nilai, status, alasan, tanggal_dibutuhkan, tanggal_selesai_kegiatan, tenggat_lpj, dicairkan_pada, nomor_bukti,
  dibuat_pada, id_pemohon, id_divisi, id_unit, id_program, id_jenis_dana, id_penerima, nama_penerima, id_lpj_asal,
  divisi(nama), unit(nama, pembukuan_terpisah), program(nama), jenis_dana(nama, sifat), rekening(nama),
  penerima:penerima_pembayaran(nama_bank, empat_digit_akhir), pemohon:nama_pengguna!id_pemohon(nama)`
