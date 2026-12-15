// Lint for mistakes that break the app at runtime: undefined names, bad imports,
// duplicate keys and unreachable code. Style is left alone.
import globals from 'globals';

export default [
  {ignores:['public/**','pocketbase/**','node_modules/**','test-results/**','playwright-report/**','vendor/**']},
  {
    files:['**/*.js','**/*.mjs'],
    languageOptions:{ecmaVersion:'latest',sourceType:'module',globals:{...globals.browser,...globals.node,...globals.serviceworker}},
    rules:{
      'no-undef':'error',
      'no-dupe-keys':'error',
      'no-dupe-args':'error',
      'no-func-assign':'error',
      'no-import-assign':'error',
      'no-const-assign':'error',
      'no-redeclare':'error',
      'no-unreachable':'error',
      'no-self-assign':'error',
      'no-unused-vars':['warn',{args:'none',caughtErrors:'none',varsIgnorePattern:'^_',ignoreRestSiblings:true}],
    },
  },
];
