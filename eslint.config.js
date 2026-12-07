import js from '@eslint/js';
import {defineConfig} from 'eslint/config';
import tseslint from 'typescript-eslint';
export default defineConfig([
  {ignores: ['dist/**', 'node_modules/**']},
  {files: ['src/**/*.ts'], extends: [js.configs.recommended, ...tseslint.configs.recommended], languageOptions: {globals: {process:'readonly', fetch:'readonly', URL:'readonly', AbortSignal:'readonly', console:'readonly', Set:'readonly', Map:'readonly'}}, rules: {'@typescript-eslint/no-explicit-any':'off', '@typescript-eslint/no-unused-vars':['error', {argsIgnorePattern:'^_', varsIgnorePattern:'^_'}]}},
  {files:['tests/**/*.mjs'], languageOptions:{globals:{process:'readonly', console:'readonly', Set:'readonly', Buffer:'readonly'}}, rules:{'no-undef':'error'}}
]);
