import { defineConfig, globalIgnores } from 'eslint/config';
import next from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...next,
  ...typescript,
  // The work screens load and reset their forms inside effects; kept that way on purpose.
  { files: ['src/components/work/**', 'src/app/(app)/**'], rules: { 'react-hooks/set-state-in-effect': 'off' } },
  globalIgnores(['.next/**', 'next-env.d.ts']),
]);
