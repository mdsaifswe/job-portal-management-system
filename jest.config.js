export default {
  testEnvironment: 'node',
  transform: {},
  verbose: true,
  testTimeout: 30000,
  setupFiles: ['<rootDir>/tests/setupEnv.js'],
  testMatch: ['**/tests/**/*.test.js'],
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/server.js',
    '!src/docs/**'
  ]
};
