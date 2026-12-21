import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { RatingRecord, RequestLogRecord } from './types.js';

export interface NewRatingInput {
  beerId: number;
  rating: number;
  comments: string | null;
  createdBy: string;
  createdAt: string;
}

export interface RequestLogInput {
  xUser: string;
  method: string;
  path: string;
  query: string;
  ip: string | null;
  userAgent: string | null;
  loggedAt: string;
}

export interface AppStore {
  addRating(input: NewRatingInput): RatingRecord;
  listRatings(beerId: number): RatingRecord[];
  logRequest(input: RequestLogInput): RequestLogRecord;
  listRequestLogs(): RequestLogRecord[];
  close(): void;
}

interface RatingRow {
  id: number;
  beer_id: number;
  rating: number;
  comments: string | null;
  created_by: string;
  created_at: string;
}

interface RequestLogRow {
  id: number;
  x_user: string;
  method: string;
  path: string;
  query: string;
  ip: string | null;
  user_agent: string | null;
  logged_at: string;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    beer_id INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comments TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ratings_beer_id ON ratings (beer_id);

  CREATE TABLE IF NOT EXISTS request_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    x_user TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    query TEXT NOT NULL DEFAULT '{}',
    ip TEXT,
    user_agent TEXT,
    logged_at TEXT NOT NULL
  );
`;

function mapRating(row: unknown): RatingRecord {
  const r = row as RatingRow;
  return {
    id: Number(r.id),
    beerId: Number(r.beer_id),
    rating: Number(r.rating),
    comments: r.comments,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

function mapRequestLog(row: unknown): RequestLogRecord {
  const r = row as RequestLogRow;
  return {
    id: Number(r.id),
    xUser: r.x_user,
    method: r.method,
    path: r.path,
    query: r.query,
    ip: r.ip,
    userAgent: r.user_agent,
    loggedAt: r.logged_at,
  };
}

/**
 * Embedded store for Task 2 (ratings) and Task 3 (request log), backed by
 * node:sqlite — the embedded database the exercise names.
 */
export function createSqliteStore(dbPath: string): AppStore {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA);

  const insertRating = db.prepare(
    'INSERT INTO ratings (beer_id, rating, comments, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  const selectRatingById = db.prepare('SELECT * FROM ratings WHERE id = ?');
  const selectRatingsByBeer = db.prepare(
    'SELECT * FROM ratings WHERE beer_id = ? ORDER BY id ASC',
  );
  const insertRequestLog = db.prepare(
    'INSERT INTO request_log (x_user, method, path, query, ip, user_agent, logged_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const selectRequestLogById = db.prepare('SELECT * FROM request_log WHERE id = ?');
  const selectRequestLogs = db.prepare('SELECT * FROM request_log ORDER BY id ASC');

  return {
    addRating(input) {
      const result = insertRating.run(
        input.beerId,
        input.rating,
        input.comments,
        input.createdBy,
        input.createdAt,
      );
      const row = selectRatingById.get(Number(result.lastInsertRowid));
      if (row === undefined) throw new Error('Inserted rating could not be read back');
      return mapRating(row);
    },

    listRatings(beerId) {
      return selectRatingsByBeer.all(beerId).map(mapRating);
    },

    logRequest(input) {
      const result = insertRequestLog.run(
        input.xUser,
        input.method,
        input.path,
        input.query,
        input.ip,
        input.userAgent,
        input.loggedAt,
      );
      const row = selectRequestLogById.get(Number(result.lastInsertRowid));
      if (row === undefined) throw new Error('Inserted request log could not be read back');
      return mapRequestLog(row);
    },

    listRequestLogs() {
      return selectRequestLogs.all().map(mapRequestLog);
    },

    close() {
      db.close();
    },
  };
}
