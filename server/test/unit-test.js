const assert = require('assert');
const jwt = require('jsonwebtoken');
const { seedClinic, getAppointments, updateAppointment } = require('../lib/store');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-for-demo';

console.log('Running unit tests...');

// JWT sign/verify
const token = jwt.sign({ userId: 'u1', role: 'Doctor', clinicId: '100' }, JWT_SECRET);
const decoded = jwt.verify(token, JWT_SECRET);
assert.strictEqual(decoded.userId, 'u1');
assert.strictEqual(decoded.role, 'Doctor');

// store tests
seedClinic('100');
const list = getAppointments('100');
assert.ok(Array.isArray(list) && list.length >= 1, 'seed should create appointments');

const updated = updateAppointment('100', 1, 'completed');
assert.strictEqual(updated.status, 'completed');

console.log('unit tests passed');
