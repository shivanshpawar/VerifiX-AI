const mongoose = require('mongoose');
const { setTimeout: delay } = require('node:timers/promises');
const env = require('./env');

const networkCodes = new Set(['EAI_AGAIN', 'ENOTFOUND', 'ESERVFAIL', 'ECONNREFUSED',
  'ECONNRESET', 'ETIMEDOUT', 'ETIMEOUT', 'ENETUNREACH', 'EHOSTUNREACH']);
const connectionErrors = new Set(['MongoNetworkError', 'MongoNetworkTimeoutError',
  'MongoServerSelectionError', 'MongooseServerSelectionError']);

function transient(error) {
  return networkCodes.has(error.code) || connectionErrors.has(error.name);
}

// Driver messages can contain database hosts, connection strings or index values.
function databaseHint(error) {
  if ([13, 18, 8000].includes(error.code)) return 'Check the database credentials and permissions in MONGO_URI.';
  if ([85, 86, 11000].includes(error.code)) return 'Check MongoDB index definitions and duplicate values before restarting.';
  if (error.name === 'MongoParseError') return 'Check the format of MONGO_URI.';
  if (transient(error)) return 'Check MongoDB availability, DNS and network access for this server.';
  return 'Check MongoDB configuration and index permissions.';
}

async function connectDB() {
  // Allow a slow cold start without extending the timeout for every later query.
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(env.mongoUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        waitQueueTimeoutMS: 5000,
        socketTimeoutMS: 15000,
        maxPoolSize: 20,
        bufferCommands: false,
      });
      return;
    } catch (error) {
      if (!transient(error) || attempt >= 3) throw error;
      console.warn('Database connection delayed. Retrying in', attempt, 's.', databaseHint(error));
      await delay(attempt * 1000);
    }
  }
}

async function initializeModels() {
  // Reservations depend on the unique indexes being present before accepting jobs.
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
}

module.exports = { connectDB, initializeModels, databaseHint };
