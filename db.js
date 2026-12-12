const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");

const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, "bitbybit.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT,
  college TEXT,
  branch TEXT,
  year TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student','mentor','admin')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS programs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  duration_weeks INTEGER NOT NULL DEFAULT 8,
  fee_paise INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  program_id INTEGER NOT NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK(status IN ('submitted','under_review','accepted','rejected','completed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(program_id) REFERENCES programs(id)
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  program_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  repo_url TEXT,
  demo_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','submitted','reviewed','approved')),
  mentor_feedback TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(program_id) REFERENCES programs(id)
);

CREATE TABLE IF NOT EXISTS certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  certificate_id TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  program_id INTEGER NOT NULL,
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','revoked')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(program_id) REFERENCES programs(id)
);


CREATE TABLE IF NOT EXISTS modules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY(program_id) REFERENCES programs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS module_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  module_id INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  UNIQUE(user_id,module_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(module_id) REFERENCES modules(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS mentor_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mentor_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  program_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(mentor_id,student_id,program_id),
  FOREIGN KEY(mentor_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(program_id) REFERENCES programs(id)
);

CREATE TABLE IF NOT EXISTS project_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  mentor_id INTEGER NOT NULL,
  score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100),
  feedback TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY(mentor_id) REFERENCES users(id) ON DELETE CASCADE
);
`);

const programs = [
  ["embedded-systems","Embedded Systems","Firmware, microcontrollers, peripherals, sensors and debugging through a guided project.",8,0],
  ["vlsi-fpga","VLSI & FPGA","Digital design, Verilog HDL, RTL, simulation, synthesis and FPGA prototyping.",10,0],
  ["iot","IoT","Sensors, ESP32/ESP8266, wireless communication, MQTT/HTTP and cloud dashboards.",8,0],
  ["software-development","Software Development","Programming, APIs, databases, Git and application development.",8,0]
];

const insert = db.prepare(`INSERT OR IGNORE INTO programs
(slug,name,description,duration_weeks,fee_paise) VALUES (?,?,?,?,?)`);
const tx = db.transaction(() => programs.forEach(p => insert.run(...p)));
tx();

function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password === "change-this-before-launch") return;
  const exists = db.prepare("SELECT id FROM users WHERE email=?").get(email);
  if (!exists) {
    const hash = bcrypt.hashSync(password, 12);
    db.prepare(`INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,'admin')`)
      .run("BitByBit Admin", email, hash);
  }
}

function ensureModules() {
  const count = db.prepare("SELECT COUNT(*) c FROM modules").get().c;
  if (count > 0) return;
  const rows = db.prepare("SELECT id,slug FROM programs").all();
  const moduleMap = {
    "embedded-systems":[
      ["Embedded foundations","MCU architecture, GPIO, timers and debugging."],
      ["Peripherals & sensors","UART, I2C, SPI and practical sensor integration."],
      ["Firmware workflow","C/C++, Git, testing and structured firmware."],
      ["Capstone build","Build, document and demonstrate a working embedded system."]
    ],
    "vlsi-fpga":[
      ["Digital design foundations","Combinational/sequential logic, timing and RTL thinking."],
      ["Verilog & simulation","Write synthesizable RTL and validate it with testbenches."],
      ["Synthesis & FPGA","Constraints, synthesis, implementation and hardware debug."],
      ["RTL capstone","Build, verify and document a substantial RTL project."]
    ],
    "iot":[
      ["IoT architecture","Devices, gateways, protocols and cloud architecture."],
      ["ESP32 & sensors","Interfaces, data acquisition and embedded networking."],
      ["MQTT & dashboards","Publish/subscribe, APIs and real-time monitoring."],
      ["IoT capstone","Build, secure and demonstrate a connected prototype."]
    ],
    "software-development":[
      ["Programming foundations","Problem solving, data structures and clean code."],
      ["Git & APIs","Version control, REST APIs and application architecture."],
      ["Databases & deployment","SQL, validation, configuration and deployment basics."],
      ["Software capstone","Build, test and document a deployable application."]
    ]
  };
  const add=db.prepare("INSERT INTO modules(program_id,title,description,position) VALUES (?,?,?,?)");
  const tx=db.transaction(()=>rows.forEach(p=>(moduleMap[p.slug]||[]).forEach((m,i)=>add.run(p.id,m[0],m[1],i+1))));
  tx();
}
ensureModules();

ensureAdmin();

module.exports = db;
