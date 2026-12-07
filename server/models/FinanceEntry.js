const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

module.exports = sequelize.define('FinanceEntry', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  actorId: { type: DataTypes.INTEGER, allowNull: false },
  cashSessionId: DataTypes.INTEGER,
  clientId: DataTypes.INTEGER,
  saleId: DataTypes.INTEGER,
  kind: { type: DataTypes.STRING(20), allowNull: false },
  method: { type: DataTypes.STRING(20), allowNull: false },
  amount: { type: DataTypes.DECIMAL(18, 2), allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  baseAmount: { type: DataTypes.DECIMAL(18, 2), allowNull: false },
  baseCurrency: { type: DataTypes.STRING(3), allowNull: false },
  rate: { type: DataTypes.DECIMAL(18, 6), allowNull: false },
  balanceAfter: DataTypes.DECIMAL(18, 2),
  label: { type: DataTypes.STRING(160), allowNull: false },
  reference: DataTypes.STRING(160),
  category: DataTypes.STRING(60),
  requestKey: { type: DataTypes.UUID, allowNull: false },
  reversalForId: DataTypes.INTEGER,
  fingerprint: { type: DataTypes.STRING(64), allowNull: false }
}, {
  tableName: 'FinanceEntries',
  updatedAt: false,
  indexes: [
    { name: 'finance_entries_reversal', unique: true, fields: ['userId', 'reversalForId'] },
    { name: 'finance_entries_request', unique: true, fields: ['userId', 'requestKey'] },
    { name: 'finance_entries_cash', fields: ['userId', 'cashSessionId', 'id'] },
    { name: 'finance_entries_client', fields: ['userId', 'clientId', 'id'] },
    { name: 'finance_entries_kind', fields: ['userId', 'kind', 'id'] },
    { name: 'finance_entries_sale', fields: ['userId', 'saleId'] }
  ]
});
