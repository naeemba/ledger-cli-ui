import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import prettierConfig from 'eslint-config-prettier/flat';
import prettierPlugin from 'eslint-plugin-prettier/recommended';

const config = [
  ...nextCoreWebVitals,
  prettierPlugin,
  prettierConfig,
  {
    rules: {
      'prettier/prettier': ['error', { usePrettierrc: true }],
      'no-console': 'error',
      // Every label names its control by htmlFor. `Field` counts as a label
      // (its `label` prop is the text), and nesting is not accepted because
      // Field renders its children beside its <label>, not inside it.
      'jsx-a11y/label-has-associated-control': [
        'error',
        {
          labelComponents: ['Label', 'Field'],
          labelAttributes: ['label'],
          assert: 'htmlFor',
        },
      ],
      // Every control has a name: aria-label, aria-labelledby, a `label` prop
      // it shows, or an id for a <label htmlFor> to point at. Table cells are
      // not form controls, and an empty one is a legitimate cell.
      'jsx-a11y/control-has-associated-label': [
        'error',
        {
          labelAttributes: ['id', 'label'],
          controlComponents: [
            'Input',
            'InputGroupInput',
            'InputGroupTextarea',
            'Textarea',
            'AmountInput',
            'Combobox',
            'CommodityCombobox',
            'AccountCombobox',
            'ChoiceToggle',
            'SelectTrigger',
          ],
          ignoreElements: ['td', 'th'],
        },
      ],
    },
  },
  {
    // Files where console.* is intentional or unavoidable.
    files: [
      'lib/log/**',
      'instrumentation*.ts',
      'instrumentation-client.ts',
      'sentry.*.config.ts',
      '**/*.test.ts',
      '**/*.test.tsx',
      '*.config.{ts,js,mjs}',
      'scripts/**',
      'features/accounts/Accounts.tsx',
    ],
    rules: { 'no-console': 'off' },
  },
  {
    // Hard navigations past the crypto gate: a client-side route transition
    // keeps the old session state, so the gate would not re-evaluate.
    files: [
      'features/crypto/SetupWizard.tsx',
      'features/crypto/LockButton.tsx',
      'features/settings/ResetEncryptionCard.tsx',
    ],
    rules: { '@next/next/no-location-assign-relative-destination': 'off' },
  },
  {
    ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', '.claude/**'],
  },
];

export default config;
