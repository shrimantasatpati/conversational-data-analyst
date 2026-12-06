import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import initSqlJs, { type Database } from "sql.js";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, "schema.sql");

// Fallback embedded schema in case serverless bundlers omit non-TS .sql assets
const FALLBACK_SCHEMA_SQL = `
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
`;

// Deterministic PRNG so seeded banking analytics are reproducible in tests & demos
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

export async function buildSeededDatabase(targetDbPath?: string): Promise<Uint8Array> {
  const wasmPath = require.resolve("sql.js/dist/sql-wasm.wasm");
  const SQL = await initSqlJs({
    locateFile: () => wasmPath
  });
  const db: Database = new SQL.Database();
  const schemaSql = fs.existsSync(SCHEMA_PATH)
    ? fs.readFileSync(SCHEMA_PATH, "utf-8")
    : FALLBACK_SCHEMA_SQL;
  db.run(schemaSql);

  const rand = createSeededRandom(20261205);

  const branches = [
    { id: 1, code: "BLR-MG", name: "Bengaluru MG Road", city: "Bengaluru", region: "South", year: 2016 },
    { id: 2, code: "MUM-BKC", name: "Mumbai BKC Hub", city: "Mumbai", region: "West", year: 2015 },
    { id: 3, code: "DEL-CP", name: "Delhi Connaught Place", city: "New Delhi", region: "North", year: 2017 },
    { id: 4, code: "HYD-HT", name: "Hyderabad Hitech City", city: "Hyderabad", region: "South", year: 2019 },
    { id: 5, code: "CCU-PS", name: "Kolkata Park Street", city: "Kolkata", region: "East", year: 2018 },
    { id: 6, code: "CHN-AS", name: "Chennai Anna Salai", city: "Chennai", region: "South", year: 2020 }
  ];

  const insertBranch = db.prepare(
    "INSERT INTO branches (branch_id, branch_code, branch_name, city, region, opened_year) VALUES (?, ?, ?, ?, ?, ?)"
  );
  for (const b of branches) {
    insertBranch.run([b.id, b.code, b.name, b.city, b.region, b.year]);
  }
  insertBranch.free();

  const customerProfiles: Array<{ name: string; segment: "Retail" | "SME" | "Corporate"; branchId: number; kyc: "Verified" | "Pending" | "Flagged" }> = [
    { name: "Aarav Mehta", segment: "Retail", branchId: 1, kyc: "Verified" },
    { name: "Priya Nair", segment: "Retail", branchId: 1, kyc: "Verified" },
    { name: "Apex Logistics Pvt Ltd", segment: "Corporate", branchId: 2, kyc: "Verified" },
    { name: "Nova Retail Traders", segment: "SME", branchId: 2, kyc: "Verified" },
    { name: "Kiran Deshmukh", segment: "Retail", branchId: 2, kyc: "Verified" },
    { name: "BluePeak Manufacturing", segment: "Corporate", branchId: 3, kyc: "Verified" },
    { name: "Sanya Kapoor", segment: "Retail", branchId: 3, kyc: "Pending" },
    { name: "Deccan MedTech LLP", segment: "SME", branchId: 4, kyc: "Verified" },
    { name: "Vikramaditya Rao", segment: "Retail", branchId: 4, kyc: "Verified" },
    { name: "Eastern Spice Exports", segment: "SME", branchId: 5, kyc: "Verified" },
    { name: "Ananya Chatterjee", segment: "Retail", branchId: 5, kyc: "Verified" },
    { name: "Zenith FinServe Ltd", segment: "Corporate", branchId: 1, kyc: "Verified" },
    { name: "Coromandel Textiles", segment: "SME", branchId: 6, kyc: "Verified" },
    { name: "Karthik Subramanian", segment: "Retail", branchId: 6, kyc: "Flagged" },
    { name: "Veridian Cloud Systems", segment: "Corporate", branchId: 1, kyc: "Verified" },
    { name: "Rohan Joshi", segment: "Retail", branchId: 2, kyc: "Verified" },
    { name: "Surya Agro Commodities", segment: "SME", branchId: 3, kyc: "Verified" },
    { name: "Meera Krishnan", segment: "Retail", branchId: 4, kyc: "Verified" },
    { name: "Indus Pharma Distributors", segment: "SME", branchId: 5, kyc: "Pending" },
    { name: "Nikhil Agarwal", segment: "Retail", branchId: 3, kyc: "Verified" },
    { name: "Coastal Marine Logistics", segment: "Corporate", branchId: 6, kyc: "Verified" },
    { name: "Trident Hardware Store", segment: "SME", branchId: 1, kyc: "Verified" },
    { name: "Divya Malhotra", segment: "Retail", branchId: 2, kyc: "Verified" },
    { name: "Bengal Handloom Co-op", segment: "SME", branchId: 5, kyc: "Verified" },
    { name: "TechBridge Solutions", segment: "SME", branchId: 4, kyc: "Verified" },
    { name: "Arjun Kulkarni", segment: "Retail", branchId: 1, kyc: "Verified" },
    { name: "Malabar Coffee Roasters", segment: "SME", branchId: 6, kyc: "Verified" },
    { name: "Ritu Sharma", segment: "Retail", branchId: 3, kyc: "Verified" },
    { name: "Orion Semiconductor India", segment: "Corporate", branchId: 4, kyc: "Verified" },
    { name: "Swastik Builders", segment: "SME", branchId: 2, kyc: "Flagged" }
  ];

  const insertCustomer = db.prepare(
    "INSERT INTO customers (customer_id, customer_code, full_name, segment, branch_id, kyc_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  customerProfiles.forEach((c, idx) => {
    const id = idx + 1;
    const month = String((idx % 6) + 1).padStart(2, "0");
    const day = String(((idx * 3) % 27) + 1).padStart(2, "0");
    insertCustomer.run([
      id,
      `CUST-${String(1000 + id)}`,
      c.name,
      c.segment,
      c.branchId,
      c.kyc,
      `2026-${month}-${day}`
    ]);
  });
  insertCustomer.free();

  // Intentional branch rejection profiles so "highest rejection rate" queries yield clear rankings:
  // Branch 3 (Delhi CP) ~36%, Branch 5 (Kolkata) ~28%, Branch 2 (Mumbai) ~18%, Branch 6 ~14%, Branch 4 ~10%, Branch 1 ~7%
  const branchRejectionWeights: Record<number, number> = {
    1: 0.07,
    2: 0.18,
    3: 0.36,
    4: 0.10,
    5: 0.28,
    6: 0.14
  };
  const rejectionReasons = [
    "Incomplete KYC documentation",
    "Address verification mismatch",
    "Risk threshold exceeded",
    "Expired corporate registration"
  ];
  const productsBySegment: Record<"Retail" | "SME" | "Corporate", string[]> = {
    Retail: ["Digital Savings Account", "Salary Prime Account", "Personal Credit Card"],
    SME: ["SME Current Account", "Merchant POS & UPI", "Working Capital Line"],
    Corporate: ["Treasury Cash Management", "Corporate FX Account", "Trade Finance Facility"]
  };

  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const insertApp = db.prepare(
    "INSERT INTO onboarding_applications (application_id, application_ref, customer_id, branch_id, segment, product_type, status, rejection_reason, submitted_at, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );

  let appId = 1;
  for (let mIdx = 0; mIdx < months.length; mIdx++) {
    const month = months[mIdx];
    // 28 applications per month across 6 months = 168 applications with realistic upward Retail & SME growth
    const countThisMonth = 24 + mIdx * 2;
    for (let i = 0; i < countThisMonth; i++) {
      const custIdx = Math.floor(rand() * customerProfiles.length);
      const cust = customerProfiles[custIdx];
      // Bias Retail & SME higher for clean comparisons, keep Corporate ~15%
      const segRoll = rand();
      const segment: "Retail" | "SME" | "Corporate" =
        segRoll < 0.52 ? "Retail" : segRoll < 0.87 ? "SME" : "Corporate";
      const branchId = cust.branchId;
      const dayNum = Math.min(28, Math.floor(rand() * 28) + 1);
      const submittedAt = `${month}-${String(dayNum).padStart(2, "0")}`;

      const rejectThreshold = branchRejectionWeights[branchId] ?? 0.15;
      const statusRoll = rand();
      let status: "Approved" | "Rejected" | "Pending" = "Approved";
      let reason: string | null = null;
      let decidedAt: string | null = `${month}-${String(Math.min(28, dayNum + 2)).padStart(2, "0")}`;

      if (statusRoll < rejectThreshold) {
        status = "Rejected";
        reason = rejectionReasons[Math.floor(rand() * rejectionReasons.length)];
      } else if (statusRoll > 0.92) {
        status = "Pending";
        decidedAt = null;
      }

      const productList = productsBySegment[segment];
      const product = productList[Math.floor(rand() * productList.length)];

      insertApp.run([
        appId,
        `APP-${month.replace("-", "")}-${String(appId).padStart(4, "0")}`,
        custIdx + 1,
        branchId,
        segment,
        product,
        status,
        reason,
        submittedAt,
        decidedAt
      ]);
      appId++;
    }
  }
  insertApp.free();

  // Transactions (~220 rows) weighted heavily toward Corporate & high-value SME accounts
  const txTypes: Array<"Credit" | "Debit" | "FX_Transfer" | "Merchant_Settlement"> = [
    "Credit",
    "Debit",
    "FX_Transfer",
    "Merchant_Settlement"
  ];
  const channels: Array<"UPI" | "NEFT" | "Wire" | "Card" | "API"> = [
    "UPI",
    "NEFT",
    "Wire",
    "Card",
    "API"
  ];

  const insertTx = db.prepare(
    "INSERT INTO transactions (transaction_id, tx_ref, customer_id, branch_id, amount, currency, tx_type, channel, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );

  let txId = 1;
  for (let i = 0; i < 220; i++) {
    const custIdx = Math.floor(rand() * customerProfiles.length);
    const cust = customerProfiles[custIdx];
    const month = months[Math.floor(rand() * months.length)];
    const day = String(Math.floor(rand() * 28) + 1).padStart(2, "0");

    let baseAmount = 450;
    if (cust.segment === "Corporate") baseAmount = 42000;
    else if (cust.segment === "SME") baseAmount = 9500;

    const amount = Number((baseAmount * (0.4 + rand() * 1.9)).toFixed(2));
    const txType =
      cust.segment === "Corporate"
        ? txTypes[Math.floor(rand() * 3) + 1]
        : txTypes[Math.floor(rand() * txTypes.length)];
    const channel =
      cust.segment === "Corporate"
        ? rand() > 0.4
          ? "Wire"
          : "API"
        : channels[Math.floor(rand() * channels.length)];
    const status = rand() < 0.93 ? "Completed" : rand() < 0.7 ? "Failed" : "Reversed";

    insertTx.run([
      txId,
      `TXN-${String(100000 + txId)}`,
      custIdx + 1,
      cust.branchId,
      amount,
      "USD",
      txType,
      channel,
      status,
      `${month}-${day}`
    ]);
    txId++;
  }
  insertTx.free();

  const binary = db.export();
  if (targetDbPath) {
    fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
    fs.writeFileSync(targetDbPath, Buffer.from(binary));
  }
  db.close();
  return binary;
}

// Run directly via `npm run seed`
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const defaultPath = path.resolve(process.cwd(), "data/banking.db");
  buildSeededDatabase(defaultPath)
    .then(() => {
      console.log(`Seeded banking SQLite database at ${defaultPath}`);
    })
    .catch((err) => {
      console.error("Failed to seed database:", err);
      process.exit(1);
    });
}
