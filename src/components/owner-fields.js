import { Field } from './form'

/** First owner of a new row in the active division. */
export const firstOwner = ({ divisionId, unitIds, programId }) => ({
  id_divisi: divisionId ?? '',
  id_unit: unitIds?.length === 1 ? unitIds[0] : '',
  id_program: programId ?? '',
})

/** Division, unit, fund and program of an input form. Hides what the active division already decides. */
export default function OwnerFields({ options, scope, values, set, withFund = true }) {
  const division = options.divisions.find((d) => d.id === values.id_divisi)
  const units = division?.unit.filter((u) => !scope.unitIds || scope.unitIds.includes(u.id)) ?? []
  const unit = units.find((u) => u.id === values.id_unit)
  const fund = options.funds.find((f) => f.id === values.id_jenis_dana)
  const programs = options.programs.filter(
    (p) => p.id_divisi === values.id_divisi && (p.id_unit ? !unit || p.id_unit === unit.id : !unit?.pembukuan_terpisah),
  )

  function setProgram(id) {
    const program = programs.find((p) => p.id === id)
    set({ id_program: id, ...(program?.id_unit && { id_unit: program.id_unit }) })
  }

  return (
    <>
      {!scope.divisionId && (
        <Field label="Divisi">
          <select value={values.id_divisi} onChange={(e) => set({ id_divisi: e.target.value, id_unit: '', id_program: '' })} required>
            <option value="">Pilih</option>
            {options.divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nama}
              </option>
            ))}
          </select>
        </Field>
      )}
      {!scope.programId && units.length > 0 && !(scope.unitIds?.length === 1) && (
        <Field label={scope.unitIds ? 'Unit' : 'Unit (opsional)'}>
          <select value={values.id_unit} onChange={(e) => set({ id_unit: e.target.value, id_program: '' })} required={!!scope.unitIds}>
            <option value="">{scope.unitIds ? 'Pilih' : 'Tanpa unit'}</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nama}
              </option>
            ))}
          </select>
        </Field>
      )}
      {withFund && (
        <>
          <Field label="Jenis dana">
            <select value={values.id_jenis_dana} onChange={(e) => set({ id_jenis_dana: e.target.value })} required>
              <option value="">Pilih</option>
              {options.funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nama}
                </option>
              ))}
            </select>
          </Field>
          {!scope.programId && (programs.length > 0 || fund?.wajib_program) && (
            <Field label={fund?.wajib_program ? 'Program' : 'Program (opsional)'} hint={fund?.wajib_program && !programs.length ? 'Belum ada program di divisi ini.' : undefined}>
              <select value={values.id_program} onChange={(e) => setProgram(e.target.value)} required={fund?.wajib_program}>
                <option value="">{fund?.wajib_program ? 'Pilih' : 'Tanpa program'}</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      )}
    </>
  )
}
