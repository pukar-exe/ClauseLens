// Everything about the SQLite database. SQLite is one normal file on the disk,
// and Node.js can open it without installing anything.
//
// Every question to the database uses "?" for values. The database then treats a
// value only as a value, so nobody can sneak in their own SQL (SQL injection).
const { DatabaseSync } = require("node:sqlite");

// Table names cannot use "?", so only names from this list are ever allowed.
const RECORD_TABLES = ["reports", "footprints", "agreements", "policy_snapshots"];

// Local SQLite is still the default. For Supabase, queries go through pg.
function openDatabase(filePath, databaseUrl, certificate) {
  if (databaseUrl) {
    const { Pool } = require("pg");
    const address = new URL(databaseUrl);
    // SSL settings belong here, not in the URL (which can override verification).
    for (const field of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) address.searchParams.delete(field);
    const ssl = { rejectUnauthorized: true };
    if (certificate) ssl.ca = certificate.replace(/\\n/g, "\n");
    const pool = new Pool({ connectionString: address.toString(), ssl, max: 3, connectionTimeoutMillis: 8000, idleTimeoutMillis: 10000 });
    pool.on("error", () => console.error("Idle database connection failed."));
    return { pool, close: () => pool.end() };
  }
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

// These helpers accept the same parameterized SQL for both databases.
// PostgreSQL uses $1, $2 ... and our private schema; SQLite uses ? and main.
async function query(database, sql, values = []) {
  if (database.pool) {
    let number = 0;
    const statement = sql.replace(/\?/g, () => "$" + (++number));
    const result = await database.pool.query(statement, values);
    return { rows: result.rows, changes: result.rowCount };
  }
  const statement = database.prepare(sql.replaceAll("clauselens.", "main."));
  if (/^\s*(SELECT|WITH)/i.test(sql)) return { rows: statement.all(...values) };
  return { changes: statement.run(...values).changes, rows: [] };
}
async function one(database, sql, values) {
  return (await query(database, sql, values)).rows[0];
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
async function listRecords(database, table, userId) {
  checkTable(table);
  const result = await query(database, `SELECT * FROM clauselens.${table} WHERE user_id = ? ORDER BY created_at DESC`, [userId]);
  return result.rows.map(rowToRecord);
}

async function countRecords(database, table, userId) {
  checkTable(table);
  const row = await one(database, `SELECT COUNT(*) AS total FROM clauselens.${table} WHERE user_id = ?`, [userId]);
  return Number(row.total);
}

async function getRecord(database, table, userId, id) {
  checkTable(table);
  const row = await one(database, `SELECT * FROM clauselens.${table} WHERE id = ? AND user_id = ?`, [id, userId]);
  return row ? rowToRecord(row) : null;
}

async function findByLocalId(database, table, userId, localId) {
  checkTable(table);
  if (!localId) return null;
  const row = await one(database, `SELECT * FROM clauselens.${table} WHERE local_id = ? AND user_id = ?`, [localId, userId]);
  return row ? rowToRecord(row) : null;
}

async function addRecord(database, table, userId, data, localId) {
  checkTable(table);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const result = await query(database, `INSERT INTO clauselens.${table} (id, user_id, local_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, local_id) DO NOTHING`,
    [id, userId, localId || null, JSON.stringify(data), now, now]);
  if (!result.changes) return findByLocalId(database, table, userId, localId);
  return getRecord(database, table, userId, id);
}

async function updateRecord(database, table, userId, id, data) {
  checkTable(table);
  await query(database, `UPDATE clauselens.${table} SET data = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    [JSON.stringify(data), new Date().toISOString(), id, userId]);
  return getRecord(database, table, userId, id);
}

async function deleteRecord(database, table, userId, id) {
  checkTable(table);
  return (await query(database, `DELETE FROM clauselens.${table} WHERE id = ? AND user_id = ?`, [id, userId])).changes > 0;
}

async function deleteAllRecords(database, table, userId) {
  checkTable(table);
  await query(database, `DELETE FROM clauselens.${table} WHERE user_id = ?`, [userId]);
}

module.exports = {
  openDatabase, query, one, listRecords, countRecords, getRecord, findByLocalId,
  addRecord, updateRecord, deleteRecord, deleteAllRecords
};
