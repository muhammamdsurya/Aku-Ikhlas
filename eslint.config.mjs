import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'

export default defineConfig([
  ...nextVitals,
  // Edge Functions must export { fetch }
  { files: ['supabase/functions/**'], rules: { 'import/no-anonymous-default-export': 'off' } },
  globalIgnores(['.next/**', 'out/**', 'playwright-report/**', 'test-results/**']),
])
