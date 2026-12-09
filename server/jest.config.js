module.exports = {
  testEnvironment: 'node',
  transform: {},
  verbose: true,
  forceExit: true,
  detectOpenHandles: true,
  testTimeout: 30000,
  ...(process.env.LUMO_RUN_INTEGRATION === '1' ? { maxWorkers: 1 } : {})
};
