import fs from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";
import { open, type Database } from "sqlite";
import { config } from "./config.js";

let db: Database | null = null;

export async function getDb() {
  if (db) return db;

  await fs.mkdir(path.dirname(config.databasePath), { recursive: true });
  db = await open({
    filename: config.databasePath,
    driver: sqlite3.Database
  });

  await db.exec("PRAGMA foreign_keys = ON;");
  await initializeSchema(db);
  return db;
}

export async function initializeSchema(database: Database) {
  await database.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      notes TEXT,
      due_date TEXT,
      priority TEXT NOT NULL DEFAULT 'normal',
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      body TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rss_feeds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS finance_watchlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS finance_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_account_id TEXT,
      name TEXT NOT NULL,
      institution TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'checking',
      balance REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      last_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS finance_budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL UNIQUE,
      limit_amount REAL NOT NULL,
      color TEXT NOT NULL DEFAULT '#3b82f6',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS finance_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_transaction_id TEXT,
      account_id INTEGER,
      merchant TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      transaction_date TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (account_id) REFERENCES finance_accounts(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_category_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_text TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS plaid_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id TEXT NOT NULL UNIQUE,
      access_token TEXT NOT NULL,
      institution_name TEXT,
      cursor TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_synced_at TEXT
    );

    CREATE TABLE IF NOT EXISTS trip_arrangements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cache_key TEXT NOT NULL UNIQUE,
      deal_id INTEGER NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS trip_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deal_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      destination TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      payload TEXT NOT NULL,
      calendar_event_id INTEGER,
      budget_category TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS grocery_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      quantity TEXT,
      category TEXT,
      supplier TEXT,
      status TEXT NOT NULL DEFAULT 'low',
      purchased INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS travel_inspirations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL DEFAULT 'instagram',
      url TEXT NOT NULL UNIQUE,
      thumbnail_url TEXT,
      title TEXT NOT NULL,
      location TEXT,
      notes TEXT,
      tags TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS travel_deals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      generated_for TEXT NOT NULL,
      destination TEXT NOT NULL,
      country TEXT,
      headline TEXT NOT NULL,
      hook TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '✈️',
      accent TEXT NOT NULL DEFAULT 'sky',
      best_months TEXT,
      trip_length TEXT,
      est_cost TEXT,
      detail TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      summary TEXT,
      servings INTEGER,
      total_minutes INTEGER,
      tags TEXT NOT NULL DEFAULT '[]',
      ingredients TEXT NOT NULL DEFAULT '[]',
      steps TEXT NOT NULL DEFAULT '[]',
      image_url TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS meal_plan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      slot TEXT NOT NULL DEFAULT 'dinner',
      recipe_id INTEGER,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(date, slot),
      FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calendar_event_overrides (
      event_id TEXT PRIMARY KEY,
      start TEXT NOT NULL,
      end TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS daily_briefs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      for_date TEXT NOT NULL UNIQUE,
      slides TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS local_calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      start TEXT NOT NULL,
      end TEXT,
      location TEXT,
      source TEXT NOT NULL DEFAULT 'local',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS assistant_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS assistant_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      actions TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_assistant_messages_conversation ON assistant_messages(conversation_id, id);

    CREATE TABLE IF NOT EXISTS share_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT,
      kind TEXT CHECK (kind IN ('recipe', 'trip')),
      status TEXT NOT NULL CHECK (status IN ('saved', 'duplicate', 'unrecognized', 'failed')),
      item_id INTEGER,
      title TEXT,
      message TEXT NOT NULL,
      content TEXT,
      image_url TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS gmail_account (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      email TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'needs_reconnect')),
      connected_at TEXT NOT NULL,
      last_checked_at TEXT,
      last_error TEXT
    );

    CREATE TABLE IF NOT EXISTS packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store TEXT,
      item TEXT NOT NULL,
      image_url TEXT,
      carrier TEXT,
      tracking_number TEXT,
      order_number TEXT,
      status TEXT NOT NULL CHECK (status IN ('ordered', 'shipped', 'out_for_delivery', 'delivered')),
      arrival_start TEXT,
      arrival_end TEXT,
      issue TEXT,
      delivered_at TEXT,
      hidden INTEGER NOT NULL DEFAULT 0,
      last_email_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS package_emails (
      gmail_id TEXT PRIMARY KEY,
      package_id INTEGER REFERENCES packages(id) ON DELETE SET NULL,
      received_at TEXT NOT NULL,
      subject TEXT,
      outcome TEXT NOT NULL CHECK (outcome IN ('package', 'skipped', 'hidden', 'pending', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_package_emails_package ON package_emails(package_id);

    CREATE TABLE IF NOT EXISTS package_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      package_id INTEGER NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('out_for_delivery', 'delivered')),
      created_at TEXT NOT NULL
    );
  `);

  await ensureColumn(database, "finance_accounts", "provider_item_id", "TEXT");
  await ensureColumn(database, "finance_accounts", "provider_account_id", "TEXT");
  await ensureColumn(database, "finance_transactions", "provider_item_id", "TEXT");
  await ensureColumn(database, "finance_transactions", "pending", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(database, "finance_transactions", "categorized_by", "TEXT NOT NULL DEFAULT 'provider'");
  await ensureColumn(database, "travel_inspirations", "thumbnail_url", "TEXT");
  await ensureColumn(database, "travel_deals", "image_url", "TEXT");
  await ensureColumn(database, "recipes", "source_url", "TEXT");
  await ensureColumn(database, "recipes", "source_name", "TEXT");
  await database.exec(`
    CREATE TABLE IF NOT EXISTS posted_clips (
      id TEXT PRIMARY KEY,
      caption TEXT NOT NULL,
      show TEXT,
      posted_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tiktok_suggestions (
      id TEXT PRIMARY KEY,
      headline TEXT NOT NULL,
      why TEXT NOT NULL,
      video_title TEXT NOT NULL,
      channel TEXT NOT NULL,
      video_url TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  // Weekend ideas from the planner routine; the newest one still ahead shows on Home.
  await database.exec(`
    CREATE TABLE IF NOT EXISTS weekend_plans (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      emoji TEXT NOT NULL,
      title TEXT NOT NULL,
      pitch TEXT NOT NULL,
      steps TEXT NOT NULL,
      start TEXT NOT NULL,
      end TEXT NOT NULL,
      place TEXT NOT NULL,
      address TEXT NOT NULL,
      cost TEXT NOT NULL,
      weather TEXT NOT NULL,
      link TEXT NOT NULL,
      video_source TEXT,
      token TEXT NOT NULL UNIQUE,
      calendar_event_id TEXT,
      created_at TEXT NOT NULL
    );
  `);
  // What the Network panel has seen on the router, and how fast the internet was.
  await database.exec(`
    CREATE TABLE IF NOT EXISTS network_devices (
      mac TEXT PRIMARY KEY,
      ip TEXT NOT NULL,
      hostname TEXT,
      name TEXT,
      kind TEXT,
      first_seen TEXT NOT NULL,
      last_seen TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS speed_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      measured_at TEXT NOT NULL,
      down_mbps REAL NOT NULL,
      up_mbps REAL NOT NULL,
      ping_ms REAL NOT NULL
    );
  `);
  // JSON array of recipe titles, so the grocery list can fold items by recipe.
  await ensureColumn(database, "grocery_items", "recipes", "TEXT");
  // A shipping email waiting for the PC to read it, as JSON; cleared once it has been read.
  await ensureColumn(database, "package_emails", "body", "TEXT");
  // A shared link is saved once; manual and AI recipes have no link and are not affected.
  await database.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_recipes_source_url ON recipes(source_url) WHERE source_url IS NOT NULL");
}

async function ensureColumn(database: Database, table: string, column: string, definition: string) {
  const columns = await database.all(`PRAGMA table_info(${table})`) as Array<{ name: string }>;
  if (!columns.some((entry) => entry.name === column)) {
    await database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
