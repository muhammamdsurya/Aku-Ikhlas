// Fictional accounts for the local database only (PRD 11). Panitia kurban follows with programs in T-04.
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
]
