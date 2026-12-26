// Everything about the SQLite database. SQLite is one normal file on the disk,
// and Node.js can open it without installing anything.
//
// Every question to the database uses "?" for values. The database then treats a
// value only as a value, so nobody can sneak in their own SQL (SQL injection).
const { DatabaseSync } = require("node:sqlite");

// Table names cannot use "?", so only names from this list are ever allowed.
const RECORD_TABLES = ["reports", "footprints", "agreements", "policy_snapshots"];

function openDatabase(filePath) {
  const database = new DatabaseSync(filePath);
  database.exec("PRAGMA foreign_keys = ON"); // deleting a user also deletes their records
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
  `);

  // The four record tables have the same columns. The record itself is kept as JSON.
  // local_id is the id a record had in the extension, so copying twice makes no doubles.
  for (const table of RECORD_TABLES) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS ${table} (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        local_id TEXT,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (user_id, local_id)
      );
    `);
  }
  return database;
}

function checkTable(table) {
  if (!RECORD_TABLES.includes(table)) throw new Error("Unknown table");
}

// Turns a database row back into the record that we send to the browser.
function rowToRecord(row) {
  return { ...JSON.parse(row.data), id: row.id, localId: row.local_id, createdAt: row.created_at, updatedAt: row.updated_at };
}

// Every function below needs the user's id. That is how one user can never
// see or change the records of another user.
function listRecords(database, table, userId) {
  checkTable(table);
  const rows = database.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY created_at DESC`).all(userId);
  return rows.map(rowToRecord);
}

function countRecords(database, table, userId) {
  checkTable(table);
  return database.prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE user_id = ?`).get(userId).total;
}

function getRecord(database, table, userId, id) {
  checkTable(table);
  const row = database.prepare(`SELECT * FROM ${table} WHERE id = ? AND user_id = ?`).get(id, userId);
  return row ? rowToRecord(row) : null;
}

function findByLocalId(database, table, userId, localId) {
  checkTable(table);
  if (!localId) return null;
  const row = database.prepare(`SELECT * FROM ${table} WHERE local_id = ? AND user_id = ?`).get(localId, userId);
  return row ? rowToRecord(row) : null;
}

function addRecord(database, table, userId, data, localId) {
  checkTable(table);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  database.prepare(`INSERT INTO ${table} (id, user_id, local_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, userId, localId || null, JSON.stringify(data), now, now);
  return getRecord(database, table, userId, id);
}

function updateRecord(database, table, userId, id, data) {
  checkTable(table);
  database.prepare(`UPDATE ${table} SET data = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
    .run(JSON.stringify(data), new Date().toISOString(), id, userId);
  return getRecord(database, table, userId, id);
}

// Returns true when something was deleted.
function deleteRecord(database, table, userId, id) {
  checkTable(table);
  return database.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).run(id, userId).changes > 0;
}

function deleteAllRecords(database, table, userId) {
  checkTable(table);
  database.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId);
}

module.exports = {
  openDatabase, listRecords, countRecords, getRecord, findByLocalId,
  addRecord, updateRecord, deleteRecord, deleteAllRecords
};
