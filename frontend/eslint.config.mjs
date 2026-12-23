import { react } from 'eslint-config-ali';

export default [
  { ignores: ['dist/**'] },
  ...react,
  {
    // 所有分支保留大括号，避免格式化换行后出现歧义。
    rules: { curly: ['error', 'all'] },
  },
  {
    files: ['src/**/*.jsx'],
    settings: { react: { version: 'detect' } },
    // React 19 不再执行 propTypes，组件参数改由 JSDoc 和 tsc 联合校验。
    rules: { 'react/prop-types': 'off' },
  },
];
