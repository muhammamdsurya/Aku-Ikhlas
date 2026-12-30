// Fictional data for the local database only (PRD 11).
export const TEST_PASSWORD = 'uji-lokal-saja'

export const TEST_USERS = [
  ['admin', 'Aminah Uji', { peran: 'admin' }],
  ['ketua', 'Karim Uji', { peran: 'ketua' }],
  ['bendahara', 'Bilal Uji', { peran: 'bendahara' }],
  ['pengawas', 'Wardah Uji', { peran: 'pengawas' }],
  ['pembina', 'Pandu Uji', { peran: 'pembina' }],
  ['sekretaris', 'Sari Uji', { peran: 'sekretaris' }],
  ['kepala.dkm', 'Dahlan Uji', { peran: 'kepala', divisi: 'DKM' }],
  ['kepala.pendidikan', 'Nur Uji', { peran: 'kepala', divisi: 'PDK' }],
  ['kepala.sosmas', 'Salman Uji', { peran: 'kepala', divisi: 'SOS' }],
  ['staf.tk', 'Tika Uji', { peran: 'staf', divisi: 'PDK', unit: 'PDK/TK' }],
  ['staf.sd', 'Sidik Uji', { peran: 'staf', divisi: 'PDK', unit: 'PDK/SD' }],
  ['staf.sosmas', 'Umar Uji', { peran: 'staf', divisi: 'SOS' }],
  ['panitia.kurban', 'Zaki Uji', { peran: 'panitia', program: 'Kurban Uji 2026' }],
]

export const TEST_PROGRAMS = [
  { nama: 'Kurban Uji 2026', divisi: 'SOS', mulai: '2026-04-01', selesai: '2027-01-31', target: 150_000_000 },
  { nama: 'Ramadhan Uji 2026', divisi: 'DKM', mulai: '2026-02-01', selesai: '2027-01-31', target: 40_000_000 },
]

/** One bank and one cash account per owner. */
export const TEST_OWNERS = ['DKM', 'SOS', 'SAR', 'EKO', 'UMU', 'PDK', 'PDK/TK', 'PDK/SD', 'PDK/Pesantren']
