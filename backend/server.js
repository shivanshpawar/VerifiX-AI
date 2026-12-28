const path = require('node:path');
const { once } = require('node:events');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const mongoose = require('mongoose');
const env = require('./src/config/env');
const { connectDB, initializeModels, databaseHint } = require('./src/config/db');

async function start() {
  await connectDB();
  // Register models after connecting so their initialization cannot time out during retries.
  const app = require('./src/app');
  const { drainScans } = require('./src/controllers/scan.controller');
  await initializeModels();
  const server = app.listen(env.port, env.production ? '0.0.0.0' : undefined);
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  await once(server, 'listening');
  console.log('API listening on port', env.port);

  function shutdown() {
    if (app.locals.draining) return;
    app.locals.draining = true;
    const deadline = setTimeout(() => server.closeAllConnections(), env.leaseMs);
    deadline.unref();
    server.close(async () => {
      clearTimeout(deadline);
      await drainScans();
      await mongoose.disconnect();
    });
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

start().catch(async error => {
  if (error.code === 'EADDRINUSE') {
    console.error('API cannot start. Port', env.port, 'is already in use. Use the running API or stop the other listener first.');
  } else if (error.code === 'EACCES' && error.syscall === 'listen') {
    console.error('API cannot start. Permission denied for port', env.port);
  } else if (error.code === 'MODULE_NOT_FOUND' || error.code === 'ERR_DLOPEN_FAILED') {
    console.error('API cannot load a dependency. Check the backend installation and Node.js version.');
  } else {
    console.error('API startup failed.', error.name, databaseHint(error));
  }
  await mongoose.disconnect();
  process.exitCode = 1;
});
