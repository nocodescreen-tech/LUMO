jest.mock('../models', () => ({ Activite: { create: jest.fn().mockResolvedValue({}) } }));
jest.mock('../utils/emailService', () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));

const express = require('express');
const request = require('supertest');
const { sendEmail } = require('../utils/emailService');
const { postgresTls } = require('../config/postgresTls');
const contactRoutes = require('../routes/contactRoutes');

test('the contact notification uses plain text and retains the original message', async () => {
  const app = express().use(express.json()).use('/contact', contactRoutes);
  const message = 'Commande <exemple>, à confirmer.';
  const result = await request(app).post('/contact').send({ nom: 'Test', email: 'test@lumo.test', message });
  expect(result.status).toBe(200);
  expect(sendEmail).toHaveBeenCalledTimes(1);
  const [payload] = sendEmail.mock.calls[0];
  expect(payload.text).toContain(message);
  expect(payload).not.toHaveProperty('html');
});

test('PostgreSQL TLS always verifies the server certificate', () => {
  expect(postgresTls('')).toEqual({ require: true, rejectUnauthorized: true, minVersion: 'TLSv1.2' });
  const pem = '-----BEGIN CERTIFICATE-----\nY2E=\n-----END CERTIFICATE-----';
  expect(postgresTls(pem.replaceAll('\n', '\\n'))).toMatchObject({ ca: pem, rejectUnauthorized: true });
  expect(() => postgresTls('invalid')).toThrow('DB_TLS_CA_PEM');
});
