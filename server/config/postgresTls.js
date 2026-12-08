function postgresTls(caInput = process.env.DB_TLS_CA_PEM) {
  const options = { require: true, rejectUnauthorized: true, minVersion: 'TLSv1.2' };
  if (caInput === undefined || caInput === '') return options;
  const ca = caInput.trim().replace(/\\n/g, '\n');
  if (!/^-----BEGIN CERTIFICATE-----\n[\s\S]+\n-----END CERTIFICATE-----$/.test(ca)) {
    throw new Error('DB_TLS_CA_PEM doit contenir le certificat d’autorité PostgreSQL au format PEM.');
  }
  return { ...options, ca };
}
module.exports = { postgresTls };
