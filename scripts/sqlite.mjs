import { createRequire } from 'node:module';

function loadSqlite() {
  const { emitWarning } = process;
  try {
    process.emitWarning = () => {};
    return createRequire(import.meta.url)('node:sqlite');
  } catch {
    throw new Error(`this needs Node.js 22.13 or newer, and this is ${process.version}.`);
  } finally {
    process.emitWarning = emitWarning;
  }
}

export function readDatabase(file, use) {
  const { DatabaseSync } = loadSqlite();
  const database = new DatabaseSync(file, { readOnly: true, timeout: 1000 });
  try {
    database.exec('BEGIN');
    return use(database);
  } finally {
    database.close();
  }
}
