/* eslint-disable no-console */

function stamp() {
  return new Date().toISOString();
}

function log(msg) {
  console.log(`[${stamp()}] ${msg}`);
}

function info(msg) {
  log(`ℹ️  ${msg}`);
}

function ok(msg) {
  log(`✅ ${msg}`);
}

function warn(msg) {
  log(`⚠️  ${msg}`);
}

function err(msg) {
  log(`❌ ${msg}`);
}

module.exports = { log, info, ok, warn, err };
