function requireLocalTestDatabase() {
  if (process.env.NODE_ENV !== 'test' || process.env.DB_HOST !== '127.0.0.1' ||
      process.env.DB_NAME_TEST !== 'lumo_commercial_test' || process.env.DATABASE_URL) {
    throw new Error('A disposable local PostgreSQL database is required for this suite');
  }
}
async function resetLocalTestDatabase(sequelize) {
  requireLocalTestDatabase();
  const [[target]] = await sequelize.query('SELECT current_database() AS name, host(inet_server_addr()) AS host');
  if (target.name !== 'lumo_commercial_test' || target.host !== '127.0.0.1') throw new Error('Unexpected test database');
  // Every integration suite starts from an empty schema, including migration history.
  await sequelize.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await sequelize.sync();
  await require('../../migrations/run')();
}
module.exports = {requireLocalTestDatabase, resetLocalTestDatabase};
