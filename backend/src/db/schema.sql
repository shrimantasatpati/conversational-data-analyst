-- Relational Banking Schema for Conversational Data Analyst

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS branches (
  branch_id INTEGER PRIMARY KEY,
  branch_code TEXT NOT NULL UNIQUE,
  branch_name TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  opened_year INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  customer_id INTEGER PRIMARY KEY,
  customer_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  branch_id INTEGER NOT NULL,
  kyc_status TEXT NOT NULL CHECK (kyc_status IN ('Verified', 'Pending', 'Flagged')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (branch_id) REFERENCES branches(branch_id)
);

CREATE TABLE IF NOT EXISTS onboarding_applications (
  application_id INTEGER PRIMARY KEY,
  application_ref TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL,
  branch_id INTEGER NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  product_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Approved', 'Rejected', 'Pending')),
  rejection_reason TEXT,
  submitted_at TEXT NOT NULL,
  decided_at TEXT,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  FOREIGN KEY (branch_id) REFERENCES branches(branch_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  transaction_id INTEGER PRIMARY KEY,
  tx_ref TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL,
  branch_id INTEGER NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  tx_type TEXT NOT NULL CHECK (tx_type IN ('Credit', 'Debit', 'FX_Transfer', 'Merchant_Settlement')),
  channel TEXT NOT NULL CHECK (channel IN ('UPI', 'NEFT', 'Wire', 'Card', 'API')),
  status TEXT NOT NULL CHECK (status IN ('Completed', 'Failed', 'Reversed')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  FOREIGN KEY (branch_id) REFERENCES branches(branch_id)
);

CREATE INDEX IF NOT EXISTS idx_apps_submitted ON onboarding_applications(submitted_at);
CREATE INDEX IF NOT EXISTS idx_apps_branch_status ON onboarding_applications(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_apps_segment ON onboarding_applications(segment);
CREATE INDEX IF NOT EXISTS idx_tx_customer ON transactions(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);
