require("dotenv").config();

const express = require("express");
const session = require("express-session");
const connectPgSimple = require("connect-pg-simple");
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const path = require("path");
const nodemailer = require("nodemailer");

// ======================================
// GOREALE AI CHATBOT MODULE
// ======================================

const {
    initializeChatbotDatabase,
    installChatbot,
    startChatbotCrawler
} = require("./ai-chatbot");

const app = express();
const PgSession = connectPgSimple(session);
// ======================================
// FRONTEND WEBSITE URL
// ======================================

const FRONTEND_URL =
    "https://gorealeagriculturalinnovators.onrender.com";
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";
const DATABASE_URL = process.env.DATABASE_URL;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!DATABASE_URL) {
    throw new Error("DATABASE_URL is missing from .env");
}

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters.");
}

app.disable("x-powered-by");
app.set("trust proxy", NODE_ENV === "production" ? 1 : false);

const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
});


// ======================================
// SECURITY AND MIDDLEWARE
// ======================================

app.use(helmet({
    contentSecurityPolicy: false
}));


// ======================================
// GOREALE CORS CONFIGURATION
// ======================================

const allowedOrigins = [
    // Public frontend
    "https://gorealeagriculturalinnovators.onrender.com",

    // Backend and admin dashboard
    "https://goreale-backend.onrender.com",

    // Local development
    "http://localhost:3000",
    "http://127.0.0.1:3000"
];

app.use(cors({
    origin: function (origin, callback) {

        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        console.error("Blocked CORS origin:", origin);

        return callback(null, false);
    },

    credentials: true,

    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS"
    ],

    allowedHeaders: [
        "Content-Type",
        "Authorization"
    ]
}));


// ======================================
// EXPRESS BODY PARSING
// ======================================

app.use(express.json({
    limit: "1mb"
}));

app.use(express.urlencoded({
    extended: false,
    limit: "1mb"
}));

// ======================================
// API RATE LIMITING
// ======================================

app.use("/api", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false
}));
app.set("trust proxy", 1);

app.use(cors({
    origin: "https://gorealeagriculturalinnovators.onrender.com",
    credentials: true
}));

app.use(express.json());

// ======================================
// PUBLIC GOREALE AI CHATBOT API
// ======================================
installChatbot(app, pool);
// ==========================================
// GOREALE STAFF ID + SIX-DIGIT START KEY
// ==========================================

const crypto = require("node:crypto");

function generateStaffID() {

    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const numbers = "123456789";
    const characters = letters + numbers;

    while (true) {

        let suffix = "";
        let hasLetter = false;
        let hasNumber = false;

        while (suffix.length < 7) {

            const character = characters[
                crypto.randomInt(0, characters.length)
            ];

            suffix += character;

            if (letters.includes(character)) {
                hasLetter = true;
            }

            if (numbers.includes(character)) {
                hasNumber = true;
            }
        }

        if (hasLetter && hasNumber) {
            return "GAI" + suffix;
        }
    }
}


// ==========================================
// GENERATE SIX-DIGIT TEMPORARY START KEY
// ==========================================

function generateStartKey() {

    return crypto.randomInt(100000, 1000000).toString();

}


// ==========================================
// GENERATE BOTH CREDENTIALS TOGETHER
// ==========================================

function generateStaffCredentials() {

    return {
        staffID: generateStaffID(),
        startKey: generateStartKey()
    };

}
// ==========================================
// GOREALE UNIFIED SESSION CONFIGURATION
// STAFF + ADMIN
// ==========================================

const sessionStore = new PgSession({
    pool,
    tableName: "admin_sessions",
    createTableIfMissing: true
});

app.use(session({

    name: "goreale_session",

    store: sessionStore,

    secret: SESSION_SECRET,

    resave: false,

    saveUninitialized: false,

    cookie: {
        httpOnly: true,
        secure: NODE_ENV === "production",
        sameSite: "none",
        maxAge: 8 * 60 * 60 * 1000
    }

}));



// ADMIN LOGIN PAGE

// ==========================================
// GOREALE ADMINISTRATION PAGE ROUTES
// ==========================================

// ADMIN LOGIN PAGE
app.get("/admin", (req, res) => {
    res.sendFile(
        path.join(__dirname, "Private", "admin.html")
    );
});

// Redirect old login URL
app.get("/admin.html", (req, res) => {
    res.redirect(301, "/admin");
});

// ADMIN DASHBOARD PAGE
app.get("/admin/dashboard", (req, res) => {
    res.sendFile(
        path.join(__dirname, "Private", "dashboard.html")
    );
});

// Redirect alternative dashboard URL
app.get("/admin-dashboard.html", (req, res) => {
    res.redirect(301, "/admin/dashboard");
});

// Redirect dashboard HTML filename
app.get("/dashboard.html", (req, res) => {
    res.redirect(301, "/admin/dashboard");
});
// ======================================
// ADMIN AUTHENTICATION PROTECTION
// ======================================

function requireAdmin(req, res, next) {
    if (!req.session || !req.session.admin) {
        return res.status(401).json({
            success: false,
            message: "Please log in to access administration."
        });
    }

    next();
}

function requireSuperAdmin(req, res, next) {
    if (
        !req.session ||
        !req.session.admin ||
        req.session.admin.role !== "superadmin"
    ) {
        return res.status(403).json({
            success: false,
            message: "Superadministrator access required."
        });
    }

    next();
}
app.get(
    "/staff-dashboard.html",
    requireStaff,
    (req, res) => {
        res.sendFile(
            path.join(
                __dirname,
                "public",
                "staff-dashboard.html"
            )
        );
    }
);
// ======================================
// STATIC FILES AND ADMIN PAGE
// ======================================


// Serve collaboration page
app.get("/collaboration.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "collaboration.html")
    );
});

// GOREALE logo:
// Public/images/goreale-logo.png
app.use(
    "/images",
    express.static(path.join(__dirname, "Public", "images"))
);

// ==========================================
// STAFF AUTHENTICATION MIDDLEWARE
// PostgreSQL-backed shared admin/staff session
// ==========================================

async function requireStaff(req, res, next) {

    try {

        // ======================================
        // CHECK STAFF SESSION
        // ======================================

        if (!req.session || !req.session.staffId) {

            return res.status(401).json({
                success: false,
                redirect: "/staff-login.html",
                message: "Please log in to continue."
            });

        }

        // ======================================
        // VERIFY STAFF ACCOUNT
        // ======================================

        const result = await pool.query(`
            SELECT
                s.staff_id,
                s.full_name,
                s.role,
                s.status,
                s.deregistered_at,
                a.must_change_pin

            FROM goreale_staff s

            INNER JOIN goreale_staff_auth a
                ON a.staff_id = s.staff_id

            WHERE s.staff_id = $1

            LIMIT 1
        `, [req.session.staffId]);

        // ======================================
        // INVALID STAFF ACCOUNT
        // ======================================

        if (result.rows.length === 0) {

            return req.session.destroy(() => {

                return res.status(401).json({
                    success: false,
                    redirect: "/staff-login.html",
                    message: "Staff account not found."
                });

            });

        }

        const staff = result.rows[0];

        // ======================================
        // CHECK ACCOUNT STATUS
        // ======================================

        if (
            String(staff.status).toLowerCase() !== "active" ||
            staff.deregistered_at
        ) {

            return req.session.destroy(() => {

                return res.status(403).json({
                    success: false,
                    redirect: "/staff-login.html",
                    message: "Your staff account is inactive."
                });

            });

        }

        // ======================================
        // REQUIRE FIRST-TIME PIN SETUP
        // ======================================

        if (staff.must_change_pin) {

            return res.status(403).json({
                success: false,
                setupRequired: true,
                redirect: "/staff-login.html?setup=1",
                message: "Please complete your PIN setup first."
            });

        }

        // ======================================
        // ATTACH VERIFIED STAFF DETAILS
        // ======================================

        req.staff = {
            staffId: staff.staff_id,
            fullName: staff.full_name,
            role: staff.role
        };

        return next();

    } catch (error) {

        console.error(
            "STAFF AUTHENTICATION ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to verify staff authentication."
        });

    }

}

// ==========================================
// REQUIRE COMPLETED STAFF PIN SETUP
// Additional protection for staff routes
// ==========================================

async function requireCompletedStaffSetup(req, res, next) {

    try {

        if (!req.staff || !req.staff.staffId) {
            return res.status(401).json({
                success: false,
                message: "Staff authentication required."
            });
        }

        const result = await pool.query(
            `
            SELECT must_change_pin
            FROM goreale_staff_auth
            WHERE staff_id = $1
            LIMIT 1
            `,
            [req.staff.staffId]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Staff authentication record not found."
            });
        }

        if (result.rows[0].must_change_pin === true) {
            return res.status(403).json({
                success: false,
                setupRequired: true,
                redirect: "/staff-login.html?setup=1",
                message: "Please complete your PIN setup first."
            });
        }

        next();

    } catch (error) {

        console.error(
            "COMPLETED STAFF SETUP CHECK ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to verify staff PIN setup."
        });

    }
}

// ==========================================
// MEETINGS & ASSIGNMENTS VALIDATION
// ==========================================

const GOREALE_POSITIONS = [
    "Chairperson",
    "Vice Chairperson",
    "Secretary",
    "Treasurer",
    "Treasure",
    "Field Officer",
    "Program Coordinator",
    "Communication Officer",
    "Mentor 1",
    "Mentor 2",
    "Mentor 3",
    "Volunteers"
];

const GOREALE_ACTIVITIES = [
    "Enrolled Members Rehearsal",
    "Workshop Training",
    "Field Work",
    "Program Coordination",
    "Grants Application"
];

function cleanText(value, maxLength = 500) {

    if (typeof value !== "string") {
        return "";
    }

    return value.trim().slice(0, maxLength);
}

function validDate(value) {

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return false;
    }

    const date = new Date(value + "T00:00:00Z");

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

function validTime(value) {

    return (
        typeof value === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    );
}

function validPosition(value) {

    return GOREALE_POSITIONS.some(
        position =>
            position.toLowerCase() ===
            String(value || "").trim().toLowerCase()
    );
}

function validActivity(value) {

    return GOREALE_ACTIVITIES.includes(value);
}

// ======================================
// DATABASE INITIALIZATION
// ======================================

async function createAdminTables() {

    // Create table if it does not exist.
    await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_users (
            id BIGSERIAL PRIMARY KEY,
            full_name VARCHAR(180),
            email VARCHAR(254) UNIQUE NOT NULL,
            password_hash TEXT,
            password TEXT,
            role VARCHAR(30) NOT NULL DEFAULT 'admin',
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            last_login TIMESTAMPTZ
        )
    `);

    // Upgrade the user's existing admin_users table safely.
    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS full_name VARCHAR(180)
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS password_hash TEXT
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS role VARCHAR(30) DEFAULT 'admin'
    `);

    // Copy the old password column into password_hash.
    await pool.query(`
        UPDATE admin_users
        SET password_hash = password
        WHERE password_hash IS NULL
          AND password IS NOT NULL
    `);

    await pool.query(`
        UPDATE admin_users
        SET full_name = 'GOREALE Administrator'
        WHERE full_name IS NULL
    `);

    // Create an initial administrator only if one does not exist.
    const email = String(process.env.ADMIN_EMAIL || "")
        .trim()
        .toLowerCase();

    const passwordHash = process.env.ADMIN_PASSWORD_HASH;
    const plainPassword = process.env.ADMIN_PASSWORD;

    if (email) {
        const existing = await pool.query(
            "SELECT id FROM admin_users WHERE email = $1",
            [email]
        );

        if (existing.rowCount === 0) {

            let hash = passwordHash;

            if (!hash && plainPassword) {
                hash = await bcrypt.hash(plainPassword, 12);
            }

            if (!hash) {
                throw new Error(
                    "Set ADMIN_PASSWORD_HASH or ADMIN_PASSWORD to create the initial administrator."
                );
            }

            await pool.query(`
                INSERT INTO admin_users
                (full_name, email, password_hash, role, is_active)
                VALUES ($1, $2, $3, 'superadmin', TRUE)
            `, [
                "GOREALE Administrator",
                email,
                hash
            ]);

            console.log("Initial GOREALE administrator created.");
        }
    }

    console.log("Administrator database ready.");
}

// ======================================
// GOREALE SERIAL IDENTIFIER
// ======================================

async function createIdentifierSchema() {

    // The collaboration_applications table must already exist.
    const table = await pool.query(`
        SELECT to_regclass('public.collaboration_applications')
        AS table_name
    `);

    if (!table.rows[0].table_name) {
        console.warn(
            "collaboration_applications table not found. Serial system was not initialized."
        );
        return;
    }

    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS serial_identifier VARCHAR(30)
    `);

    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()
    `);

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS
        idx_collaboration_serial_identifier
        ON collaboration_applications(serial_identifier)
    `);

    await pool.query(`
        CREATE SEQUENCE IF NOT EXISTS goreale_serial_sequence
        START WITH 1849
        INCREMENT BY 1
    `);

    console.log("GOREALE serial identifier system ready.");
}

// ======================================
// DATABASE INITIALIZATION
// ======================================

// 1. ADMINISTRATOR TABLES
// ======================================

async function createAdminTables() {

    await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_users (
            id BIGSERIAL PRIMARY KEY,
            full_name VARCHAR(180),
            email VARCHAR(254) UNIQUE NOT NULL,
            password_hash TEXT,
            password TEXT,
            role VARCHAR(30) NOT NULL DEFAULT 'admin',
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            last_login TIMESTAMPTZ
        )
    `);

    // Safely upgrade existing administrator table.
    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS full_name VARCHAR(180)
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS password_hash TEXT
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE
    `);

    await pool.query(`
        ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS role VARCHAR(30) DEFAULT 'admin'
    `);

    // Migrate old password values where necessary.
    await pool.query(`
        UPDATE admin_users
        SET password_hash = password
        WHERE password_hash IS NULL
          AND password IS NOT NULL
    `);

    await pool.query(`
        UPDATE admin_users
        SET full_name = 'GOREALE Administrator'
        WHERE full_name IS NULL
    `);

    // Create initial administrator only when one does not exist.
    const email = String(process.env.ADMIN_EMAIL || "")
        .trim()
        .toLowerCase();

    const passwordHash = process.env.ADMIN_PASSWORD_HASH;
    const plainPassword = process.env.ADMIN_PASSWORD;

    if (email) {

        const existing = await pool.query(
            "SELECT id FROM admin_users WHERE email = $1",
            [email]
        );

        if (existing.rowCount === 0) {

            let hash = passwordHash;

            if (!hash && plainPassword) {
                hash = await bcrypt.hash(plainPassword, 12);
            }

            if (!hash) {
                throw new Error(
                    "Set ADMIN_PASSWORD_HASH or ADMIN_PASSWORD to create the initial administrator."
                );
            }

            await pool.query(`
                INSERT INTO admin_users
                (full_name, email, password_hash, role, is_active)
                VALUES ($1, $2, $3, 'superadmin', TRUE)
            `, [
                "GOREALE Administrator",
                email,
                hash
            ]);

            console.log("Initial GOREALE administrator created.");
        }
    }

    console.log("Administrator database ready.");
}

// ==========================================
// CREATE STAFF PROFILE TABLE
// ==========================================

async function createStaffTable() {

    await pool.query(`
        CREATE TABLE IF NOT EXISTS goreale_staff (

            staff_id VARCHAR(20) PRIMARY KEY,
            full_name VARCHAR(150) NOT NULL,
            gender VARCHAR(20) NOT NULL,
            dob DATE NOT NULL,
            role VARCHAR(100) NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'active',
            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
            deregistered_at TIMESTAMPTZ

        );
    `);

 // ======================================
 // CREATE STAFF AUTHENTICATION TABLE
 // TEMPORARY PIN + PERMANENT PIN SYSTEM
 // ======================================

await pool.query(`
    CREATE TABLE IF NOT EXISTS goreale_staff_auth (

        staff_id VARCHAR(20) PRIMARY KEY
            REFERENCES goreale_staff(staff_id)
            ON DELETE CASCADE,

        -- PIN authentication (bcrypt hash)
        pin_hash TEXT,

        -- First-time PIN change requirement
        must_change_pin BOOLEAN NOT NULL DEFAULT TRUE,

        -- Temporary six-digit Start Key (bcrypt hash)
        start_key_hash TEXT,

        start_key_expires_at TIMESTAMPTZ,

        start_key_used_at TIMESTAMPTZ,

        -- Login security
        failed_attempts INTEGER NOT NULL DEFAULT 0,

        locked_until TIMESTAMPTZ,

        -- Account timestamps
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

        last_login TIMESTAMPTZ

    );
`);


// ======================================
// MIGRATE EXISTING AUTHENTICATION TABLE
// ======================================

await pool.query(`
    ALTER TABLE goreale_staff_auth

        ADD COLUMN IF NOT EXISTS pin_hash TEXT,

        ADD COLUMN IF NOT EXISTS must_change_pin
            BOOLEAN NOT NULL DEFAULT TRUE,

        ADD COLUMN IF NOT EXISTS start_key_hash TEXT,

        ADD COLUMN IF NOT EXISTS start_key_expires_at
            TIMESTAMPTZ,

        ADD COLUMN IF NOT EXISTS start_key_used_at
            TIMESTAMPTZ,

        ADD COLUMN IF NOT EXISTS failed_attempts
            INTEGER NOT NULL DEFAULT 0,

        ADD COLUMN IF NOT EXISTS locked_until
            TIMESTAMPTZ,

        ADD COLUMN IF NOT EXISTS created_at
            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

        ADD COLUMN IF NOT EXISTS updated_at
            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

        ADD COLUMN IF NOT EXISTS last_login
            TIMESTAMPTZ;
`);

// ======================================
// REMOVE OBSOLETE ACTIVATION CODE COLUMNS
// ======================================

await pool.query(`
    ALTER TABLE goreale_staff_auth
        DROP COLUMN IF EXISTS activation_code_hash,
        DROP COLUMN IF EXISTS activation_code_expires_at,
        DROP COLUMN IF EXISTS activation_code_used_at;
`);

// ======================================
// ADD NEW START KEY AUTHENTICATION COLUMNS
// ======================================

await pool.query(`
    ALTER TABLE goreale_staff_auth
        ADD COLUMN IF NOT EXISTS start_key_hash TEXT,
        ADD COLUMN IF NOT EXISTS start_key_expires_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS start_key_used_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS must_change_pin BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS failed_attempts INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
`);

console.log("GOREALE staff authentication table ready.");

} // END createStaffTable()


// ==========================================
// GOREALE STAFF COMMUNICATION TABLES
// ==========================================

async function createStaffCommunicationTables() {

    // PRIVATE STAFF MESSAGES
    await pool.query(`
        CREATE TABLE IF NOT EXISTS staff_messages (

            id BIGSERIAL PRIMARY KEY,

            sender_staff_id VARCHAR(20) NOT NULL
                REFERENCES goreale_staff(staff_id)
                ON DELETE CASCADE,

            recipient_staff_id VARCHAR(20) NOT NULL
                REFERENCES goreale_staff(staff_id)
                ON DELETE CASCADE,

            message TEXT NOT NULL,

            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP

        );
    `);

    // ORGANIZATION ANNOUNCEMENTS
    await pool.query(`
        CREATE TABLE IF NOT EXISTS staff_announcements (

            id BIGSERIAL PRIMARY KEY,

            title VARCHAR(200) NOT NULL,

            message TEXT NOT NULL,

            created_by VARCHAR(20)
                REFERENCES goreale_staff(staff_id)
                ON DELETE SET NULL,

            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP

        );
    `);

    // PUBLIC STAFF MESSAGES
    await pool.query(`
        CREATE TABLE IF NOT EXISTS staff_public_messages (

            id BIGSERIAL PRIMARY KEY,

            sender_staff_id VARCHAR(20) NOT NULL
                REFERENCES goreale_staff(staff_id)
                ON DELETE CASCADE,

            message TEXT NOT NULL,

            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP

        );
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_public_messages_created
        ON staff_public_messages(created_at DESC);
    `);

    // INDEXES
    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_messages_sender
        ON staff_messages(sender_staff_id);
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_messages_recipient
        ON staff_messages(recipient_staff_id);
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_messages_created
        ON staff_messages(created_at DESC);
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_announcements_created
        ON staff_announcements(created_at DESC);
    `);

    console.log("GOREALE staff communication tables ready.");

}


// ==========================================
// GOREALE MEETINGS & ASSIGNMENTS TABLES
// ==========================================

async function createMeetingsAssignmentsTables() {

    // ======================================
    // MEETINGS TABLE
    // ======================================

    await pool.query(`
        CREATE TABLE IF NOT EXISTS goreale_meetings (

            id BIGSERIAL PRIMARY KEY,

            meeting_title VARCHAR(200) NOT NULL,

            meeting_type VARCHAR(100) NOT NULL,

            meeting_date DATE NOT NULL,

            meeting_time TIME NOT NULL,

            meeting_venue VARCHAR(255) NOT NULL,

            description TEXT,

            status VARCHAR(30) NOT NULL DEFAULT 'scheduled',

            created_by VARCHAR(100),

            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

            updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP

        );
    `);


    // ======================================
    // ASSIGNMENTS TABLE
    // ======================================

    await pool.query(`
        CREATE TABLE IF NOT EXISTS goreale_assignments (

            id BIGSERIAL PRIMARY KEY,

            assignment_type VARCHAR(150) NOT NULL,

            assignment_title VARCHAR(255) NOT NULL,

            assigned_position VARCHAR(100) NOT NULL,

            assigned_staff_id VARCHAR(20)
                REFERENCES goreale_staff(staff_id)
                ON DELETE SET NULL,

            assignment_date DATE NOT NULL,

            assignment_time TIME NOT NULL,

            assignment_venue VARCHAR(255) NOT NULL,

            assignment_description TEXT NOT NULL,

            completion_deadline DATE,

            priority VARCHAR(20) NOT NULL DEFAULT 'Normal',

            status VARCHAR(30) NOT NULL DEFAULT 'pending',

            assigned_by VARCHAR(100),

            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

            updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP

        );
    `);
// ======================================
// DATABASE MIGRATIONS
// ======================================

await pool.query(`
    ALTER TABLE goreale_meetings

        ADD COLUMN IF NOT EXISTS updated_at
            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

        ADD COLUMN IF NOT EXISTS created_by
            VARCHAR(100),

        ADD COLUMN IF NOT EXISTS status
            VARCHAR(30) NOT NULL DEFAULT 'scheduled';
`);

await pool.query(`
    ALTER TABLE goreale_assignments

        ADD COLUMN IF NOT EXISTS updated_at
            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

        ADD COLUMN IF NOT EXISTS assigned_staff_id
            VARCHAR(20),

        ADD COLUMN IF NOT EXISTS completion_deadline
            DATE,

        ADD COLUMN IF NOT EXISTS priority
            VARCHAR(20) NOT NULL DEFAULT 'Normal',

        ADD COLUMN IF NOT EXISTS status
            VARCHAR(30) NOT NULL DEFAULT 'pending';
`);

    // ======================================
    // INDEXES
    // ======================================

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_goreale_meetings_date
        ON goreale_meetings(meeting_date);
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_goreale_assignments_position
        ON goreale_assignments(LOWER(assigned_position));
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_goreale_assignments_staff
        ON goreale_assignments(assigned_staff_id);
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_goreale_assignments_date
        ON goreale_assignments(assignment_date);
    `);

await pool.query(`
    CREATE INDEX IF NOT EXISTS
    idx_goreale_meetings_status
    ON goreale_meetings(status);
`);

await pool.query(`
    CREATE INDEX IF NOT EXISTS
    idx_goreale_assignments_status
    ON goreale_assignments(status);
`);

await pool.query(`
    CREATE INDEX IF NOT EXISTS
    idx_goreale_assignments_deadline
    ON goreale_assignments(completion_deadline);
`);

await pool.query(`
    CREATE INDEX IF NOT EXISTS
    idx_goreale_assignments_created_by
    ON goreale_assignments(assigned_by);
`);
    console.log(
        "GOREALE meetings and assignments tables ready."
    );
// ==========================================
// ASSIGNMENT DATABASE COMPATIBILITY
// ==========================================

await pool.query(`
    ALTER TABLE goreale_assignments

    ADD COLUMN IF NOT EXISTS assigned_by
        VARCHAR(100),

    ADD COLUMN IF NOT EXISTS assigned_staff_id
        VARCHAR(20),

    ADD COLUMN IF NOT EXISTS completion_deadline
        DATE,

    ADD COLUMN IF NOT EXISTS priority
        VARCHAR(20) NOT NULL DEFAULT 'Normal',

    ADD COLUMN IF NOT EXISTS status
        VARCHAR(30) NOT NULL DEFAULT 'pending',

    ADD COLUMN IF NOT EXISTS updated_at
        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
`);

await pool.query(`
    CREATE INDEX IF NOT EXISTS
    idx_assignments_staff_position
    ON goreale_assignments(
        assigned_staff_id,
        LOWER(assigned_position)
    );
`);

await pool.query(`
    CREATE INDEX IF NOT EXISTS
    idx_assignments_date_status
    ON goreale_assignments(
        assignment_date,
        status
    );
`);
}

// ======================================
// 2. COLLABORATION APPLICATIONS TABLE
// ======================================

async function createCollaborationTable() {

    await pool.query(`
        CREATE TABLE IF NOT EXISTS collaboration_applications (
            id SERIAL PRIMARY KEY,

            applicant_type VARCHAR(100) NOT NULL,
            full_name VARCHAR(255) NOT NULL,
            organisation VARCHAR(255),
            position VARCHAR(255),

            email VARCHAR(255) NOT NULL,
            phone VARCHAR(50) NOT NULL,
            country VARCHAR(150) NOT NULL,
            location VARCHAR(255),
            website TEXT,

            interests JSONB NOT NULL DEFAULT '[]'::jsonb,
            other_interest TEXT,

            collaboration_types JSONB NOT NULL DEFAULT '[]'::jsonb,
            other_approach TEXT,

            proposal_title VARCHAR(255) NOT NULL,
            proposal_description TEXT NOT NULL,
            proposed_role TEXT NOT NULL,

            resources TEXT,
            outcomes TEXT NOT NULL,
            duration VARCHAR(100),
            start_date DATE,

            additional_information TEXT,
            profile_link TEXT,
            document_link TEXT,
            referral VARCHAR(100),

            declaration BOOLEAN NOT NULL DEFAULT TRUE,

            status VARCHAR(50) NOT NULL DEFAULT 'pending',

            serial_identifier VARCHAR(30) UNIQUE,

            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
updated_at TIMESTAMPTZ DEFAULT NOW()
        )
    `);
    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP
        DEFAULT CURRENT_TIMESTAMP
    `);
    // Safely add serial columns to an existing table.
    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS serial_identifier VARCHAR(30)
    `);

    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()
    `);

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS
        idx_collaboration_serial_identifier
        ON collaboration_applications(serial_identifier)
    `);

    console.log("Collaboration applications table ready.");
}


 // ==========================================
 // GOREALE STAFF HELPDESK DATABASE TABLE
 // STAFF MANAGEMENT ONLY
 // SERVER-GENERATED TICKET NUMBERS
 // ==========================================

async function createHelpdeskTable() {

    // 1. Create table for new installations.
    await pool.query(`
        CREATE TABLE IF NOT EXISTS helpdesk_tickets (

            id BIGSERIAL PRIMARY KEY,

            ticket_number VARCHAR(60) UNIQUE NOT NULL,

            name VARCHAR(255) NOT NULL,

            email VARCHAR(255) NOT NULL,

            phone VARCHAR(60),

            category VARCHAR(120),

            subject VARCHAR(255) NOT NULL,

            priority VARCHAR(30) NOT NULL DEFAULT 'normal',

            description TEXT NOT NULL,

            status VARCHAR(40) NOT NULL DEFAULT 'pending',

            staff_reply TEXT,

            resolution_note TEXT,

            handled_by_staff_id VARCHAR(20)
                REFERENCES goreale_staff(staff_id)
                ON DELETE SET NULL,

            responded_at TIMESTAMPTZ,

            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    
    // 2. Safely upgrade existing tables.
    // Add missing staff management columns without affecting existing data.

    await pool.query(`
        ALTER TABLE helpdesk_tickets

        ADD COLUMN IF NOT EXISTS staff_reply TEXT,

        ADD COLUMN IF NOT EXISTS resolution_note TEXT,

        ADD COLUMN IF NOT EXISTS handled_by_staff_id VARCHAR(20),

        ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ,

        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
            DEFAULT NOW();
    `);


    // 3. Migrate existing administrator responses.
    // Preserve all existing response data.

    await pool.query(`
        DO $$
        BEGIN

            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                AND table_name = 'helpdesk_tickets'
                AND column_name = 'admin_reply'
            )
            THEN

                UPDATE helpdesk_tickets
                SET staff_reply = COALESCE(
                    staff_reply,
                    admin_reply
                );

                ALTER TABLE helpdesk_tickets
                DROP COLUMN admin_reply;

            END IF;

        END
        $$;
    `);

    // 4. Ensure staff foreign key exists.

    await pool.query(`
        DO $$
        BEGIN

            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conname = 'fk_helpdesk_handled_by_staff'
                AND conrelid = 'helpdesk_tickets'::regclass
            )
            THEN

                ALTER TABLE helpdesk_tickets
                ADD CONSTRAINT fk_helpdesk_handled_by_staff
                FOREIGN KEY (handled_by_staff_id)
                REFERENCES goreale_staff(staff_id)
                ON DELETE SET NULL;

            END IF;

        END
        $$;
    `);

    // 5. Indexes for staff Helpdesk management.

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_helpdesk_ticket_created
        ON helpdesk_tickets(created_at DESC)
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_helpdesk_ticket_status
        ON helpdesk_tickets(status)
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS
        idx_helpdesk_ticket_handler
        ON helpdesk_tickets(handled_by_staff_id)
    `);

    console.log(
        "Goreale Staff Helpdesk database ready."
    );
}


// ======================================
// 3. GOREALE SERIAL IDENTIFIER SYSTEM
// ======================================

async function createIdentifierSchema() {

    const table = await pool.query(`
        SELECT to_regclass('public.collaboration_applications')
        AS table_name
    `);

    if (!table.rows[0].table_name) {
        console.warn(
            "Collaboration table not found. Serial system was not initialized."
        );
        return;
    }

    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS serial_identifier VARCHAR(30)
    `);

    await pool.query(`
        ALTER TABLE collaboration_applications
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()
    `);

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS
        idx_collaboration_serial_identifier
        ON collaboration_applications(serial_identifier)
    `);

    await pool.query(`
        CREATE SEQUENCE IF NOT EXISTS goreale_serial_sequence
        START WITH 1849
        INCREMENT BY 1
    `);

    console.log("GOREALE serial identifier system ready.");
}




// ==========================================
// INITIALIZE GOREALE DATABASE
// ==========================================

async function initializeDatabase() {

    console.log("Initializing GOREALE database...");

    // ======================================
    // ADMINISTRATOR ACCOUNTS
    // ======================================

    await createAdminTables();


    // ======================================
    // COLLABORATION APPLICATIONS
    // ======================================

    await createCollaborationTable();


    // ======================================
    // APPLICATION SERIAL NUMBERS
    // ======================================

    await createIdentifierSchema();


    // ======================================
    // HELPDESK TICKETS
    // ======================================

    await createHelpdeskTable();


    // ======================================
    // STAFF PROFILE + AUTHENTICATION
    // ======================================

    // Creates:
    // 1. goreale_staff
    // 2. goreale_staff_auth

    await createStaffTable();


    // ======================================
    // STAFF COMMUNICATION
    // ======================================

    // Creates:
    // 1. staff_messages
    // 2. staff_announcements

    await createStaffCommunicationTables();
    
// ======================================
    // MEETINGS ASSIGNMENTS
    // ======================================

await createMeetingsAssignmentsTables();

    // ======================================
    // INITIALIZATION COMPLETE
    // ======================================

    console.log(
        "All GOREALE database systems initialized successfully."
    );

}



// ======================================
// GOREALE GMAIL CONFIGURATION
// ======================================

const GMAIL_USER = process.env.GMAIL_USER;
const GMAIL_APP_PASSWORD =
    process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");

const mailTransporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: GMAIL_USER,
        pass: GMAIL_APP_PASSWORD
    }
});

// ======================================
// ADMIN LOGIN
// ======================================

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts. Try again later."
    }
});

app.post("/api/admin/login", loginLimiter, async (req, res) => {

    try {
        const email = String(req.body.email || "")
            .trim()
            .toLowerCase();

        const password = String(req.body.password || "");

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Enter your email and password."
            });
        }

        const result = await pool.query(`
            SELECT id, full_name, email, password_hash,
                   role, is_active
            FROM admin_users
            WHERE email = $1
            LIMIT 1
        `, [email]);

        const admin = result.rows[0];

        if (
            !admin ||
            !admin.is_active ||
            !admin.password_hash ||
            !(await bcrypt.compare(password, admin.password_hash))
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid login credentials."
            });
        }

        req.session.regenerate(async error => {

            if (error) {
                console.error(error);

                return res.status(500).json({
                    success: false,
                    message: "Unable to create login session."
                });
            }

            req.session.admin = {
                id: admin.id,
                name: admin.full_name || "GOREALE Administrator",
                email: admin.email,
                role: admin.role
            };

            try {
                await pool.query(`
                    UPDATE admin_users
                    SET last_login = NOW()
                    WHERE id = $1
                `, [admin.id]);

                req.session.save(saveError => {

                    if (saveError) {
                        console.error(saveError);

                        return res.status(500).json({
                            success: false,
                            message: "Unable to save login session."
                        });
                    }

                    res.json({
                        success: true,
                        message: "Login successful.",
                        admin: req.session.admin
                    });
                });

            } catch (dbError) {
                console.error(dbError);

                req.session.destroy(() => {});

                res.status(500).json({
                    success: false,
                    message: "Unable to complete login."
                });
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            success: false,
            message: "Login failed."
        });
    }
});

// ======================================
// CHECK ADMIN SESSION
// ======================================

app.get("/api/admin/me", requireAdmin, (req, res) => {
    res.json({
        success: true,
        admin: req.session.admin
    });
});

// ======================================
// ADMIN LOGOUT
// ======================================

app.post("/api/admin/logout", requireAdmin, (req, res) => {

    req.session.destroy(error => {

        if (error) {
            return res.status(500).json({
                success: false,
                message: "Logout failed."
            });
        }

        res.clearCookie("goreale_admin_session", {
            httpOnly: true,
            secure: NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        res.json({
            success: true,
            message: "You have logged out successfully."
        });
    });
});


async function sendGorealeEmail({ to, subject, html }) {

    if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
        console.error("Gmail credentials are missing.");
        return false;
    }

    try {
        await mailTransporter.sendMail({
            from: `"GOREALE Agricultural Innovators | No Reply" <${GMAIL_USER}>`,
            replyTo: "gorealeinnovators@gmail.com",
            to,
            subject,
            html
        });

        console.log("Email sent successfully to:", to);
        return true;

    } catch (error) {
        console.error("Gmail delivery error:", error.message);
        return false;
    }
}



// ======================================
// COLLABORATION APPLICATION SUBMISSION
// ======================================

app.post("/api/collaborations", async (req, res) => {
    try {
        const {
            applicantType,
            fullName,
            organisation,
            position,
            email,
            phone,
            country,
            location,
            website,
            interests,
            otherInterest,
            collaborationType,
            otherApproach,
            proposalTitle,
            proposalDescription,
            role,
            resources,
            outcomes,
            duration,
            startDate,
            additional,
            profileLink,
            documentLink,
            referral,
            declaration
        } = req.body;

        // ======================================
        // VALIDATE REQUIRED INFORMATION
        // ======================================

        if (
            !applicantType ||
            !fullName ||
            !email ||
            !phone ||
            !country ||
            !proposalTitle ||
            !proposalDescription ||
            !role ||
            !outcomes
        ) {
            return res.status(400).json({
                success: false,
                message: "Please complete all required fields."
            });
        }

        if (!Array.isArray(interests) || interests.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Select at least one collaboration area."
            });
        }

        if (!Array.isArray(collaborationType) || collaborationType.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Select at least one collaboration approach."
            });
        }

        if (declaration !== true) {
            return res.status(400).json({
                success: false,
                message: "Please accept the declaration."
            });
        }

        // ======================================
        // SAVE APPLICATION TO DATABASE
        // ======================================

        const result = await pool.query(
            `INSERT INTO collaboration_applications (
                applicant_type,
                full_name,
                organisation,
                position,
                email,
                phone,
                country,
                location,
                website,
                interests,
                other_interest,
                collaboration_types,
                other_approach,
                proposal_title,
                proposal_description,
                proposed_role,
                resources,
                outcomes,
                duration,
                start_date,
                additional_information,
                profile_link,
                document_link,
                referral,
                declaration
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9,
                $10::jsonb, $11, $12::jsonb, $13, $14, $15,
                $16, $17, $18, $19, $20, $21, $22, $23, $24, $25
            )
            RETURNING id, created_at, status`,
            [
                applicantType,
                fullName.trim(),
                organisation || null,
                position || null,
                email.trim().toLowerCase(),
                phone.trim(),
                country.trim(),
                location || null,
                website || null,
                JSON.stringify(interests),
                otherInterest || null,
                JSON.stringify(collaborationType),
                otherApproach || null,
                proposalTitle.trim(),
                proposalDescription.trim(),
                role.trim(),
                resources || null,
                outcomes.trim(),
                duration || null,
                startDate || null,
                additional || null,
                profileLink || null,
                documentLink || null,
                referral || null,
                true
            ]
        );

        // ======================================
        // SEND SUBMISSION CONFIRMATION
        // NO-REPLY NOTIFICATION
        // ======================================

        const application = result.rows[0];

        await sendGorealeEmail({
            to: email.trim().toLowerCase(),

            subject: "Collaboration Application Received - GOREALE",

            html: `
                <div style="font-family:Arial,sans-serif;background:#F5F5DC;padding:25px;">
                    <div style="max-width:600px;margin:auto;background:white;padding:25px;border-radius:8px;">

                        <h2 style="color:#355E3B;">
                            GOREALE Agricultural Innovators
                        </h2>

                        <p>Dear ${fullName.trim()},</p>

                        <p>
                            Thank you for submitting your collaboration application.
                        </p>

                        <p>
                            We have successfully received your application and our team will review it.
                        </p>

                        <p>
                            <strong>Application ID:</strong> ${application.id}
                        </p>

                        <p>
                            <strong>Proposal:</strong> ${proposalTitle.trim()}
                        </p>

                        <p>
                            <strong>Status:</strong> Pending
                        </p>

                        <p>
                            We appreciate your interest in working with GOREALE Agricultural Innovators.
                        </p>

                        <p style="color:#355E3B;">
                            GOREALE Agricultural Innovators
                        </p>

                        <hr style="border:none;border-top:1px solid #ddd;margin-top:25px;">

                        <p style="font-size:12px;color:#777;">
                            This is an automated notification. Please do not reply directly to this email.
                            For assistance, contact:
                            <a href="mailto:gorealelinnovators@gmail.com">
                                gorealeinnovators@gmail.com 
                            </a>
                        </p>

                    </div>
                </div>
            `
        });

        // ======================================
        // RETURN SUCCESS RESPONSE
        // ======================================

        return res.status(201).json({
            success: true,
            message: "Your collaboration application has been submitted successfully.",
            application: application
        });

    } catch (error) {
        console.error("Collaboration submission error:", error);

        return res.status(500).json({
            success: false,
            message: "We could not submit your application. Please try again later."
        });
    }
});

// ======================================
// DASHBOARD STATISTICS
// ======================================

app.get(
    "/api/admin/dashboard",
    requireAdmin,
    async (req, res) => {

        try {
            const result = await pool.query(`
                SELECT
                    COUNT(*)::int AS total,
                    COUNT(*) FILTER (
                        WHERE status = 'pending'
                    )::int AS pending,
                    COUNT(*) FILTER (
                        WHERE status = 'under_review'
                    )::int AS under_review,
                    COUNT(*) FILTER (
                        WHERE status = 'approved'
                    )::int AS approved,
                    COUNT(*) FILTER (
                        WHERE status = 'rejected'
                    )::int AS rejected,
                    COUNT(*) FILTER (
                        WHERE submitted_at >= CURRENT_DATE
                    )::int AS today
                FROM collaboration_applications
            `);

            res.json({
                success: true,
                statistics: result.rows[0]
            });

        } catch (error) {
            console.error(error);

            res.status(500).json({
                success: false,
                message: "Unable to load dashboard statistics."
            });
        }
    }
);


// ======================================
// GET APPLICATIONS
// ======================================

app.get(
    "/api/admin/applications",
    requireAdmin,
    async (req, res) => {

        try {
            const page = Math.max(
                parseInt(req.query.page, 10) || 1,
                1
            );

            const limit = Math.min(
                Math.max(parseInt(req.query.limit, 10) || 20, 1),
                100
            );

            const offset = (page - 1) * limit;

            const status = String(req.query.status || "").trim();
            const search = String(req.query.search || "").trim();

            const allowedStatuses = [
                "pending",
                "under_review",
                "approved",
                "rejected"
            ];

            if (status && !allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application status."
                });
            }

            const conditions = [];
            const values = [];

            if (status) {
                values.push(status);

                conditions.push(
                    `status = $${values.length}::VARCHAR(50)`
                );
            }

            if (search) {
                values.push(`%${search}%`);

                conditions.push(`
                    (
                        full_name ILIKE $${values.length}::TEXT
                        OR email ILIKE $${values.length}::TEXT
                        OR organisation ILIKE $${values.length}::TEXT
                        OR proposal_title ILIKE $${values.length}::TEXT
                    )
                `);
            }

            const where = conditions.length
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

            const count = await pool.query(`
                SELECT COUNT(*)::INTEGER AS total
                FROM collaboration_applications
                ${where}
            `, values);

            const result = await pool.query(`
                SELECT
                    id,
                    applicant_type,
                    full_name,
                    organisation,
                    email,
                    phone,
                    proposal_title,
                    status,
                    submitted_at,
                    created_at,
                    updated_at,
                    serial_identifier

                FROM collaboration_applications

                ${where}

                ORDER BY
                    COALESCE(submitted_at, created_at) DESC,
                    id DESC

                LIMIT $${values.length + 1}::INTEGER
                OFFSET $${values.length + 2}::INTEGER

            `, [...values, limit, offset]);

            return res.json({
                success: true,
                total: count.rows[0].total,
                page,
                limit,
                applications: result.rows
            });

        } catch (error) {
            console.error("Get applications error:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve applications."
            });
        }
    }
);


// ======================================
// GET ONE APPLICATION
// ======================================

app.get(
    "/api/admin/applications/:id",
    requireAdmin,
    async (req, res) => {

        try {
            if (!/^\d+$/.test(req.params.id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application ID."
                });
            }

            const result = await pool.query(`
                SELECT *
                FROM collaboration_applications
                WHERE id = $1
            `, [req.params.id]);

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Application not found."
                });
            }

            res.json({
                success: true,
                application: result.rows[0]
            });

        } catch (error) {
            console.error(error);

            res.status(500).json({
                success: false,
                message: "Unable to retrieve application."
            });
        }
    }
);


// ======================================
// UPDATE APPLICATION STATUS
// NO-REPLY APPROVAL / REJECTION EMAILS
// ======================================

app.patch(
    "/api/admin/applications/:id/status",
    requireAdmin,
    async (req, res) => {

        const id = req.params.id;
        const status = String(req.body.status || "").trim();

        const allowedStatuses = [
            "pending",
            "under_review",
            "approved",
            "rejected"
        ];

        if (!/^\d+$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID."
            });
        }

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application status."
            });
        }

        try {

            const previousResult = await pool.query(
                `SELECT status FROM collaboration_applications WHERE id = $1`,
                [id]
            );

            if (!previousResult.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Application not found."
                });
            }

            const previousStatus = previousResult.rows[0].status;

            // ======================================
            // UPDATE APPLICATION
            // ======================================

            const result = await pool.query(`
                UPDATE collaboration_applications
                SET
                    status = $2::VARCHAR(50),

                    serial_identifier = CASE
                        WHEN $2 = 'approved'
                             AND serial_identifier IS NULL
                        THEN
                            'GAIUSIN-' ||
                            nextval('goreale_serial_sequence')::TEXT
                        ELSE serial_identifier
                    END,

                    updated_at = NOW()

                WHERE id = $1::INTEGER

                RETURNING
                    id,
                    full_name,
                    email,
                    status,
                    serial_identifier,
                    updated_at

            `, [id, status]);

            const application = result.rows[0];

            // ======================================
            // SEND APPROVAL EMAIL
            // ======================================

            if (
                status === "approved" &&
                previousStatus !== "approved"
            ) {

                await sendGorealeEmail({

                    to: application.email,

                    subject: "Collaboration Application Approved - GOREALE",

                    html: `
                        <div style="font-family:Arial,sans-serif;background:#F5F5DC;padding:25px;">
                            <div style="max-width:600px;margin:auto;background:white;padding:25px;border-radius:8px;">

                                <h2 style="color:#355E3B;">
                                    Congratulations!
                                </h2>

                                <p>Dear ${application.full_name},</p>

                                <p>
                                    We are pleased to inform you that your collaboration application has been approved.
                                </p>

                                <p>
                                    <strong>Your GOREALE Identification Number:</strong>
                                </p>

                                <h2 style="color:#355E3B;">
                                    ${application.serial_identifier}
                                </h2>

                                <p>
                                    Please retain this identification number for future communication.
                                </p>

                                <p>
                                    Thank you for choosing to collaborate with GOREALE Agricultural Innovators.
                                </p>

                                <p style="color:#355E3B;">
                                    GOREALE Agricultural Innovators
                                </p>

                                <hr style="border:none;border-top:1px solid #ddd;margin-top:25px;">

                                <p style="font-size:12px;color:#777;">
                                    This is an automated notification. Please do not reply directly to this email.
                                    For assistance, contact:
                                    <a href="mailto:gorealeinnovators@gmail.com">
                                        gorealelinnovators@gmail.com
                                    </a>
                                </p>

                            </div>
                        </div>
                    `
                });
            }

            // ======================================
            // SEND REJECTION EMAIL
            // ======================================

            if (
                status === "rejected" &&
                previousStatus !== "rejected"
            ) {

                await sendGorealeEmail({

                    to: application.email,

                    subject: "Collaboration Application Update - GOREALE",

                    html: `
                        <div style="font-family:Arial,sans-serif;background:#F5F5DC;padding:25px;">
                            <div style="max-width:600px;margin:auto;background:white;padding:25px;border-radius:8px;">

                                <h2 style="color:#355E3B;">
                                    Application Update
                                </h2>

                                <p>Dear ${application.full_name},</p>

                                <p>
                                    Thank you for your interest in collaborating with GOREALE Agricultural Innovators.
                                </p>

                                <p>
                                    After reviewing your application, we regret to inform you that it has not been approved at this time.
                                </p>

                                <p>
                                    We sincerely appreciate your time and interest in our initiatives.
                                </p>

                                <p style="color:#355E3B;">
                                    GOREALE Agricultural Innovators
                                </p>

                                <hr style="border:none;border-top:1px solid #ddd;margin-top:25px;">

                                <p style="font-size:12px;color:#777;">
                                    This is an automated notification. Please do not reply directly to this email.
                                    For assistance, contact:
                                    <a href="mailto:gorealeinnovators@gmail.com">
                                        gorealelinnovators@gmail.com
                                    </a>
                                </p>

                            </div>
                        </div>
                    `
                });
            }

            // ======================================
            // RESPONSE
            // ======================================

            return res.json({
                success: true,
                message: "Application status updated successfully.",
                application: {
                    id: application.id,
                    fullName: application.full_name,
                    email: application.email,
                    status: application.status,
                    serialIdentifier: application.serial_identifier,
                    updatedAt: application.updated_at
                }
            });

        } catch (error) {

            console.error("Application status update error:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to update application status."
            });
        }
    }
);


// ======================================
// DELETE APPLICATION
// SUPERADMIN ONLY
// ======================================

app.delete(
    "/api/admin/applications/:id",
    requireSuperAdmin,
    async (req, res) => {

        try {
            if (!/^\d+$/.test(req.params.id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application ID."
                });
            }

            const result = await pool.query(`
                DELETE FROM collaboration_applications
                WHERE id = $1
                RETURNING id
            `, [req.params.id]);

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Application not found."
                });
            }

            res.json({
                success: true,
                message: "Application deleted successfully."
            });

        } catch (error) {
            console.error(error);

            res.status(500).json({
                success: false,
                message: "Unable to delete application."
            });
        }
    }
);


// ======================================
// SUBMIT SUPPORT TICKET
// ======================================

app.post("/api/helpdesk/tickets", async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            category,
            subject,
            priority,
            description
        } = req.body;

        // Validate required fields
        if (
            !name?.trim() ||
            !email?.trim() ||
            !category ||
            !subject?.trim() ||
            !description?.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Please complete all required fields."
            });
        }

        // Validate priority
        const validPriorities = ["Normal", "High", "Urgent"];

        if (!validPriorities.includes(priority)) {
            return res.status(400).json({
                success: false,
                message: "Invalid priority level."
            });
        }

        // Generate unique ticket number
        const ticketNumber =
            `GAI-${new Date().getFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;

        const result = await pool.query(
            `INSERT INTO helpdesk_tickets
            (
                ticket_number,
                name,
                email,
                phone,
                category,
                subject,
                priority,
                description
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING
                ticket_number,
                status,
                created_at,
                updated_at`,
            [
                ticketNumber,
                name.trim(),
                email.trim().toLowerCase(),
                phone ? phone.trim() : null,
                category,
                subject.trim(),
                priority,
                description.trim()
            ]
        );

        const ticket = result.rows[0];

        return res.status(201).json({
            success: true,
            message: "Support request submitted successfully.",
            ticketNumber: ticket.ticket_number,
            status: ticket.status,
            createdAt: ticket.created_at,
            updatedAt: ticket.updated_at
        });

    } catch (error) {
        console.error("Helpdesk submission error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to submit your request. Please try again."
        });
    }
});


// ==========================================
// REGISTER NEW STAFF
// POST /api/admin/staff
// Generates Staff ID + Six-Digit Start Key
// ==========================================

app.post("/api/admin/staff", requireAdmin, async (req, res) => {

    let client;
    let transactionStarted = false;

    try {

        const { fullName, gender, dob, role } = req.body;

        // ======================================
        // VALIDATE REQUIRED FIELDS
        // ======================================

        if (!fullName || !gender || !dob || !role) {
            return res.status(400).json({
                success: false,
                message: "All staff fields are required."
            });
        }

        if (
            typeof fullName !== "string" ||
            typeof gender !== "string" ||
            typeof dob !== "string" ||
            typeof role !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid staff information."
            });
        }

        const cleanName = fullName.trim().replace(/\s+/g, " ");
        const cleanRole = role.trim();

        if (cleanName.length < 2 || cleanName.length > 150) {
            return res.status(400).json({
                success: false,
                message: "Staff name must be between 2 and 150 characters."
            });
        }

        if (!cleanRole || cleanRole.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid staff position."
            });
        }

        if (!["Male", "Female", "Other"].includes(gender)) {
            return res.status(400).json({
                success: false,
                message: "Invalid gender selection."
            });
        }

        // ======================================
        // VALIDATE DATE OF BIRTH
        // ======================================

        if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
            return res.status(400).json({
                success: false,
                message: "Invalid date of birth."
            });
        }

        const birthDate = new Date(dob + "T00:00:00Z");

        if (
            Number.isNaN(birthDate.getTime()) ||
            birthDate.toISOString().slice(0, 10) !== dob ||
            birthDate.getTime() > Date.now()
        ) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid date of birth."
            });
        }

        // ======================================
        // CONNECT TO DATABASE
        // ======================================

        client = await pool.connect();

        // ======================================
        // GENERATE UNIQUE STAFF CREDENTIALS
        // ======================================

        for (let attempt = 1; attempt <= 10; attempt++) {

            const { staffID, startKey } =
                generateStaffCredentials();

            const startKeyHash = await bcrypt.hash(startKey, 12);

            try {

                // ==================================
                // BEGIN TRANSACTION
                // ==================================

                await client.query("BEGIN");
                transactionStarted = true;

                // ==================================
                // INSERT STAFF PROFILE
                // ==================================

                const staffResult = await client.query(
                    `
                    INSERT INTO goreale_staff
                    (
                        staff_id,
                        full_name,
                        gender,
                        dob,
                        role
                    )
                    VALUES ($1, $2, $3, $4, $5)

                    RETURNING
                        staff_id,
                        full_name,
                        gender,
                        dob,
                        role,
                        status,
                        created_at
                    `,
                    [
                        staffID,
                        cleanName,
                        gender,
                        dob,
                        cleanRole
                    ]
                );

                // ==================================
                // INSERT STAFF AUTHENTICATION
                // ==================================

                await client.query(
                    `
                    INSERT INTO goreale_staff_auth
                    (
                        staff_id,
                        pin_hash,
                        start_key_hash,
                        must_change_pin,
                        start_key_expires_at,
                        created_at,
                        updated_at
                    )
                    VALUES (
                        $1,
                        NULL,
                        $2,
                        TRUE,
                        CURRENT_TIMESTAMP + INTERVAL '24 hours',
                        CURRENT_TIMESTAMP,
                        CURRENT_TIMESTAMP
                    )
                    `,
                    [
                        staffID,
                        startKeyHash
                    ]
                );

                // ==================================
                // COMMIT TRANSACTION
                // ==================================

                await client.query("COMMIT");
                transactionStarted = false;

                // ==================================
                // RETURN STAFF CREDENTIALS
                // ==================================

                return res.status(201).json({

                    success: true,

                    message: "Staff registered successfully.",

                    staff: staffResult.rows[0],

                    credentials: {
                        staffID,
                        startKey
                    },

                    notice:
                        "The Start Key is temporary. The staff member must change it to a private six-digit PIN during their first login."

                });

            } catch (dbError) {

                // ==================================
                // ROLLBACK FAILED TRANSACTION
                // ==================================

                if (transactionStarted) {

                    await client.query("ROLLBACK");

                    transactionStarted = false;

                }

                // ==================================
                // RETRY DUPLICATE STAFF ID
                // ==================================

                if (
                    dbError.code === "23505" &&
                    attempt < 10
                ) {

                    console.warn(
                        "Duplicate Staff ID generated. Retrying:",
                        staffID
                    );

                    continue;

                }

                throw dbError;

            }

        }

        // ======================================
        // MAXIMUM RETRIES EXCEEDED
        // ======================================

        return res.status(500).json({

            success: false,

            message:
                "Unable to generate a unique Staff ID. Please try again."

        });

    } catch (error) {

        // ======================================
        // GENERAL ERROR HANDLING
        // ======================================

        console.error(
            "STAFF REGISTRATION ERROR:",
            error.message,
            error.code,
            error.constraint
        );

        if (client && transactionStarted) {

            try {

                await client.query("ROLLBACK");

                transactionStarted = false;

            } catch (rollbackError) {

                console.error(
                    "STAFF REGISTRATION ROLLBACK ERROR:",
                    rollbackError.message
                );

            }

        }

        return res.status(500).json({

            success: false,

            message:
                "Server error during staff registration."

        });

    } finally {

        // ======================================
        // RELEASE DATABASE CONNECTION
        // ======================================

        if (client) {
            client.release();
        }

    }

});


// ==========================================
// GET ALL STAFF
// GET /api/admin/staff
// ==========================================

app.get("/api/admin/staff", requireAdmin, async (req, res) => {

    try {

        const result = await pool.query(`
            SELECT
                staff_id,
                full_name,
                gender,
                dob,
                role,
                status,
                created_at,
                deregistered_at

            FROM goreale_staff

            ORDER BY created_at DESC
        `);

        return res.json({

            success: true,

            count: result.rowCount,

            // Identify whether logged-in user is superadmin.
            isSuperadmin: req.user?.role === "superadmin",

            staff: result.rows

        });

    } catch (error) {

        console.error("FETCH STAFF ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve staff records."
        });

    }

});
// ==========================================
// DEREGISTER STAFF
// PATCH /api/admin/staff/:id/deregister
// ==========================================

app.patch(
    "/api/admin/staff/:id/deregister",
    requireAdmin,
    async (req, res) => {

        try {

            const staffID = req.params.id.trim().toUpperCase();

            const result = await pool.query(
                `
                UPDATE goreale_staff

                SET
                    status = 'inactive',
                    deregistered_at = CURRENT_TIMESTAMP

                WHERE staff_id = $1
                AND status = 'active'

                RETURNING *
                `,
                [staffID]
            );

            if (!result.rowCount) {

                return res.status(404).json({
                    success: false,
                    message: "Active staff record not found."
                });

            }

            return res.json({
                success: true,
                message: "Staff successfully deregistered.",
                staff: result.rows[0]
            });

        } catch (error) {

            console.error("DEREGISTER STAFF ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to deregister staff."
            });

        }

    }
);
// ==========================================
// PERMANENTLY DELETE STAFF
// DELETE /api/admin/staff/:id
// SUPERADMIN ONLY
// ==========================================

app.delete(
    "/api/admin/staff/:id",
    requireAdmin,
    async (req, res) => {

        try {

            if (req.user?.role !== "superadmin") {

                return res.status(403).json({
                    success: false,
                    message: "Only a superadmin can permanently delete staff records."
                });

            }

            const staffID = req.params.id.trim().toUpperCase();

            const result = await pool.query(
                `
                DELETE FROM goreale_staff
                WHERE staff_id = $1
                RETURNING staff_id
                `,
                [staffID]
            );

            if (!result.rowCount) {

                return res.status(404).json({
                    success: false,
                    message: "Staff record not found."
                });

            }

            return res.json({
                success: true,
                message: "Staff record permanently deleted."
            });

        } catch (error) {

            console.error("DELETE STAFF ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to delete staff record."
            });

        }

    }
);


// ==========================================
// ADMIN: CREATE MEETING
// POST /api/admin/meetings
// ==========================================

app.post(
    "/api/admin/meetings",
    requireAdmin,
    async (req, res) => {

        try {

            const {
                meeting_title,
                meeting_type,
                meeting_date,
                meeting_time,
                meeting_venue,
                description
            } = req.body;

            const title = cleanText(meeting_title, 200);
            const type = cleanText(meeting_type, 100);
            const venue = cleanText(meeting_venue, 255);
            const agenda = cleanText(description, 5000);

            if (
                !title ||
                !type ||
                !venue ||
                !validDate(meeting_date) ||
                !validTime(meeting_time)
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Complete all required meeting details."
                });

            }

            const result = await pool.query(
                `
                INSERT INTO goreale_meetings
                (
                    meeting_title,
                    meeting_type,
                    meeting_date,
                    meeting_time,
                    meeting_venue,
                    description,
                    created_by
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7)

                RETURNING *
                `,
                [
                    title,
                    type,
                    meeting_date,
                    meeting_time,
                    venue,
                    agenda,
                    String(req.session.admin.email || "Administrator")
                ]
            );

            return res.status(201).json({

                success: true,
                message: "Meeting scheduled successfully.",
                meeting: result.rows[0]

            });

        } catch (error) {

            console.error("CREATE MEETING ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to schedule meeting."
            });

        }

    }
);


// ==========================================
// ADMIN: GET ALL MEETINGS
// GET /api/admin/meetings
// ==========================================

app.get(
    "/api/admin/meetings",
    requireAdmin,
    async (req, res) => {

        try {

            const result = await pool.query(`
                SELECT *
                FROM goreale_meetings
                ORDER BY meeting_date DESC, meeting_time DESC
            `);

            return res.json({

                success: true,
                meetings: result.rows

            });

        } catch (error) {

            console.error("GET ADMIN MEETINGS ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve meetings."
            });

        }

    }
);


// ==========================================
// ADMIN: UPDATE MEETING
// PUT /api/admin/meetings/:id
// ==========================================

app.put(
    "/api/admin/meetings/:id",
    requireAdmin,
    async (req, res) => {

        try {

            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) || id < 1) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid meeting ID."
                });
            }

            const {
                meeting_title,
                meeting_type,
                meeting_date,
                meeting_time,
                meeting_venue,
                description,
                status
            } = req.body;

            const title = cleanText(meeting_title, 200);
            const type = cleanText(meeting_type, 100);
            const venue = cleanText(meeting_venue, 255);
            const agenda = cleanText(description, 5000);

            if (
                !title ||
                !type ||
                !venue ||
                !validDate(meeting_date) ||
                !validTime(meeting_time) ||
                !["scheduled", "completed", "cancelled"].includes(status)
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Invalid meeting information."
                });

            }

            const result = await pool.query(
                `
                UPDATE goreale_meetings
                SET
                    meeting_title = $1,
                    meeting_type = $2,
                    meeting_date = $3,
                    meeting_time = $4,
                    meeting_venue = $5,
                    description = $6,
                    status = $7,
                    updated_at = CURRENT_TIMESTAMP

                WHERE id = $8

                RETURNING *
                `,
                [
                    title,
                    type,
                    meeting_date,
                    meeting_time,
                    venue,
                    agenda,
                    status,
                    id
                ]
            );

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Meeting not found."
                });
            }

            return res.json({
                success: true,
                message: "Meeting updated successfully.",
                meeting: result.rows[0]
            });

        } catch (error) {

            console.error("UPDATE MEETING ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to update meeting."
            });

        }

    }
);


// ==========================================
// ADMIN: DELETE MEETING
// DELETE /api/admin/meetings/:id
// ==========================================

app.delete(
    "/api/admin/meetings/:id",
    requireAdmin,
    async (req, res) => {

        try {

            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) || id < 1) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid meeting ID."
                });
            }

            const result = await pool.query(
                `
                DELETE FROM goreale_meetings
                WHERE id = $1
                RETURNING id
                `,
                [id]
            );

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Meeting not found."
                });
            }

            return res.json({
                success: true,
                message: "Meeting deleted successfully."
            });

        } catch (error) {

            console.error("DELETE MEETING ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to delete meeting."
            });

        }

    }
);

// ==========================================
// ADMIN: CREATE ASSIGNMENT
// POST /api/admin/assignments
// ==========================================

app.post(
    "/api/admin/assignments",
    requireAdmin,
    async (req, res) => {

        try {

            const {
                assignment_type,
                assignment_title,
                assigned_position,
                assigned_staff_id,
                assignment_date,
                assignment_time,
                assignment_venue,
                assignment_description,
                completion_deadline,
                priority
            } = req.body;

            const activity = cleanText(assignment_type, 150);
            const title = cleanText(assignment_title, 255);
            const position = cleanText(assigned_position, 100);
            const venue = cleanText(assignment_venue, 255);
            const instructions = cleanText(
                assignment_description,
                10000
            );

            const staffId = assigned_staff_id
                ? cleanText(assigned_staff_id, 20)
                : null;

            const selectedPriority = priority || "Normal";

            if (
                !validActivity(activity) ||
                !title ||
                !validPosition(position) ||
                !venue ||
                !instructions ||
                !validDate(assignment_date) ||
                !validTime(assignment_time) ||
                !["Normal", "High", "Urgent"].includes(selectedPriority)
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Invalid or incomplete assignment information."
                });

            }

            if (
                completion_deadline &&
                !validDate(completion_deadline)
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Invalid completion deadline."
                });

            }

            // If a specific staff member is supplied,
            // verify that their role matches the assignment.

            if (staffId) {

                const staffResult = await pool.query(
                    `
                    SELECT staff_id, role, status
                    FROM goreale_staff
                    WHERE staff_id = $1
                    LIMIT 1
                    `,
                    [staffId]
                );

                if (!staffResult.rowCount) {
                    return res.status(404).json({
                        success: false,
                        message: "Selected staff member not found."
                    });
                }

                const staff = staffResult.rows[0];

                if (
                    staff.status !== "active" ||
                    staff.role.trim().toLowerCase() !==
                    position.toLowerCase()
                ) {

                    return res.status(400).json({
                        success: false,
                        message: "Selected staff member does not match the assigned position."
                    });

                }

            }

            const result = await pool.query(
                `
                INSERT INTO goreale_assignments
                (
                    assignment_type,
                    assignment_title,
                    assigned_position,
                    assigned_staff_id,
                    assignment_date,
                    assignment_time,
                    assignment_venue,
                    assignment_description,
                    completion_deadline,
                    priority,
                    assigned_by
                )

                VALUES (
                    $1, $2, $3, $4, $5,
                    $6, $7, $8, $9, $10, $11
                )

                RETURNING *
                `,
                [
                    activity,
                    title,
                    position,
                    staffId,
                    assignment_date,
                    assignment_time,
                    venue,
                    instructions,
                    completion_deadline || null,
                    selectedPriority,
                    String(req.session.admin.email || "Administrator")
                ]
            );

            return res.status(201).json({

                success: true,
                message: "Responsibility assigned successfully.",
                assignment: result.rows[0]

            });

        } catch (error) {

            console.error("CREATE ASSIGNMENT ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to create assignment."
            });

        }

    }
);


// ==========================================
// ADMIN: GET ALL ASSIGNMENTS
// GET /api/admin/assignments
// ==========================================

app.get(
    "/api/admin/assignments",
    requireAdmin,
    async (req, res) => {

        try {

            const result = await pool.query(`
                SELECT
                    a.*,
                    s.full_name AS assigned_staff_name

                FROM goreale_assignments a

                LEFT JOIN goreale_staff s
                    ON s.staff_id = a.assigned_staff_id

                ORDER BY
                    a.assignment_date DESC,
                    a.assignment_time DESC
            `);

            return res.json({

                success: true,
                assignments: result.rows

            });

        } catch (error) {

            console.error("GET ADMIN ASSIGNMENTS ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve assignments."
            });

        }

    }
);


// ==========================================
// ADMIN: UPDATE ASSIGNMENT
// PUT /api/admin/assignments/:id
// ==========================================

app.put(
    "/api/admin/assignments/:id",
    requireAdmin,
    async (req, res) => {

        try {

            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) || id < 1) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid assignment ID."
                });
            }

            const {
                assignment_type,
                assignment_title,
                assigned_position,
                assigned_staff_id,
                assignment_date,
                assignment_time,
                assignment_venue,
                assignment_description,
                completion_deadline,
                priority,
                status
            } = req.body;

            const activity = cleanText(assignment_type, 150);
            const title = cleanText(assignment_title, 255);
            const position = cleanText(assigned_position, 100);
            const venue = cleanText(assignment_venue, 255);
            const instructions = cleanText(
                assignment_description,
                10000
            );

            const staffId = assigned_staff_id
                ? cleanText(assigned_staff_id, 20)
                : null;

            if (
                !validActivity(activity) ||
                !title ||
                !validPosition(position) ||
                !venue ||
                !instructions ||
                !validDate(assignment_date) ||
                !validTime(assignment_time) ||
                (
                    completion_deadline &&
                    !validDate(completion_deadline)
                ) ||
                !["Normal", "High", "Urgent"].includes(priority) ||
                !["pending", "in_progress", "completed"].includes(status)
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Invalid assignment information."
                });

            }

            if (staffId) {

                const staffResult = await pool.query(
                    `
                    SELECT staff_id, role, status
                    FROM goreale_staff
                    WHERE staff_id = $1
                    LIMIT 1
                    `,
                    [staffId]
                );

                if (
                    !staffResult.rowCount ||
                    staffResult.rows[0].status !== "active" ||
                    staffResult.rows[0].role.trim().toLowerCase() !==
                    position.toLowerCase()
                ) {

                    return res.status(400).json({
                        success: false,
                        message: "Invalid staff member for this position."
                    });

                }

            }

            const result = await pool.query(
                `
                UPDATE goreale_assignments
                SET
                    assignment_type = $1,
                    assignment_title = $2,
                    assigned_position = $3,
                    assigned_staff_id = $4,
                    assignment_date = $5,
                    assignment_time = $6,
                    assignment_venue = $7,
                    assignment_description = $8,
                    completion_deadline = $9,
                    priority = $10,
                    status = $11,
                    updated_at = CURRENT_TIMESTAMP

                WHERE id = $12

                RETURNING *
                `,
                [
                    activity,
                    title,
                    position,
                    staffId,
                    assignment_date,
                    assignment_time,
                    venue,
                    instructions,
                    completion_deadline || null,
                    priority,
                    status,
                    id
                ]
            );

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Assignment not found."
                });
            }

            return res.json({
                success: true,
                message: "Assignment updated successfully.",
                assignment: result.rows[0]
            });

        } catch (error) {

            console.error("UPDATE ASSIGNMENT ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to update assignment."
            });

        }

    }
);


// ==========================================
// ADMIN: DELETE ASSIGNMENT
// DELETE /api/admin/assignments/:id
// ==========================================

app.delete(
    "/api/admin/assignments/:id",
    requireAdmin,
    async (req, res) => {

        try {

            const id = Number(req.params.id);

            if (!Number.isSafeInteger(id) || id < 1) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid assignment ID."
                });
            }

            const result = await pool.query(
                `
                DELETE FROM goreale_assignments
                WHERE id = $1
                RETURNING id
                `,
                [id]
            );

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Assignment not found."
                });
            }

            return res.json({
                success: true,
                message: "Assignment deleted successfully."
            });

        } catch (error) {

            console.error("DELETE ASSIGNMENT ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to delete assignment."
            });

        }

    }
);

// ==========================================
// GOREALE STAFF LOGIN
// POST /api/staff/login
//
// Supports:
// 1. Temporary Start Key (first-time login)
// 2. Permanent six-digit PIN (normal login)
// ==========================================

app.post("/api/staff/login", async (req, res) => {

try {  

    const staffId = String(req.body.staffId || "")  
        .trim()  
        .toUpperCase();  

    // Frontend sends both Start Key and permanent PIN  
    // using the property name "pin".  
    const pin = String(req.body.pin || "").trim();  

    // ======================================  
    // VALIDATE INPUT  
    // ======================================  

    if (!/^GAI[A-Z0-9]{7}$/.test(staffId)) {  

        return res.status(400).json({  
            success: false,  
            message: "Enter a valid GOREALE Staff ID."  
        });  

    }  

    if (!/^\d{6}$/.test(pin)) {  

        return res.status(400).json({  
            success: false,  
            message: "Enter your six-digit Start Key or permanent PIN."  
        });  

    }  

    // ======================================  
    // GET STAFF AUTHENTICATION RECORD  
    // ======================================  

    const result = await pool.query(`  
        SELECT  
            staff_id,  
            pin_hash,  
            must_change_pin,  
            start_key_hash,  
            start_key_expires_at,  
            start_key_used_at,  
            failed_attempts,  
            locked_until  
        FROM goreale_staff_auth  
        WHERE staff_id = $1  
        LIMIT 1  
    `, [staffId]);  

    if (result.rows.length === 0) {  

        return res.status(401).json({  
            success: false,  
            message: "Invalid Staff ID or PIN."  
        });  

    }  

    const auth = result.rows[0];  

    // ======================================  
    // CHECK ACCOUNT LOCK  
    // ======================================  

    if (  
        auth.locked_until &&  
        new Date(auth.locked_until) > new Date()  
    ) {  

        return res.status(423).json({  
            success: false,  
            message: "Your account is temporarily locked. Please try again later."  
        });  

    }  

    // ======================================  
    // DETERMINE LOGIN TYPE  
    // ======================================  

    const firstTimeLogin =  
        auth.must_change_pin === true ||  
        !auth.pin_hash;  

    // ======================================  
    // FIRST-TIME LOGIN: VERIFY START KEY  
    // ======================================  

    if (firstTimeLogin) {  

        if (  
            !auth.start_key_hash ||  
            auth.start_key_used_at ||  
            !auth.start_key_expires_at ||  
            new Date(auth.start_key_expires_at) <= new Date()  
        ) {  

            return res.status(401).json({  
                success: false,  
                message: "Your Start Key is invalid, expired, or already used. Contact the administrator."  
            });  

        }  

        const validStartKey = await bcrypt.compare(  
            pin,  
            auth.start_key_hash  
        );  

        if (!validStartKey) {  

            const attempts = Number(auth.failed_attempts || 0) + 1;  

            const locked = attempts >= 5;  

            await pool.query(`  
                UPDATE goreale_staff_auth  
                SET  
                    failed_attempts = $2,  
                    locked_until = CASE  
                        WHEN $3 = TRUE  
                        THEN NOW() + INTERVAL '15 minutes'  
                        ELSE NULL  
                    END,  
                    updated_at = NOW()  
                WHERE staff_id = $1  
            `, [staffId, attempts, locked]);  

            return res.status(401).json({  
                success: false,  
                message: locked  
                    ? "Too many incorrect attempts. Your account is locked for 15 minutes."  
                    : "Invalid Staff ID or Start Key."  
            });  

        }  

        // ==================================  
        // START KEY VERIFIED  
        // PIN SETUP IS REQUIRED  
        // ==================================  

        await pool.query(`  
            UPDATE goreale_staff_auth  
            SET  
                failed_attempts = 0,  
                locked_until = NULL,  
                updated_at = NOW()  
            WHERE staff_id = $1  
        `, [staffId]);  

        return res.status(200).json({  

            success: true,  

            setupRequired: true,  

            mustChangePin: true,  

            staffId: staffId,  

            message: "Your Start Key has been verified. Create your permanent six-digit PIN."  

        });  

    }  

    // ======================================  
    // NORMAL LOGIN: VERIFY PERMANENT PIN  
    // ======================================  

    const validPin = await bcrypt.compare(  
        pin,  
        auth.pin_hash  
    );  

    if (!validPin) {  

        const attempts = Number(auth.failed_attempts || 0) + 1;  

        const locked = attempts >= 5;  

        await pool.query(`  
            UPDATE goreale_staff_auth  
            SET  
                failed_attempts = $2,  
                locked_until = CASE  
                    WHEN $3 = TRUE  
                    THEN NOW() + INTERVAL '15 minutes'  
                    ELSE NULL  
                END,  
                updated_at = NOW()  
            WHERE staff_id = $1  
        `, [staffId, attempts, locked]);  

        return res.status(401).json({  
            success: false,  
            message: locked  
                ? "Too many incorrect attempts. Your account is locked for 15 minutes."  
                : "Invalid Staff ID or PIN."  
        });  

    }  

    // ======================================  
    // SUCCESSFUL PERMANENT PIN LOGIN  
    // CREATE STAFF SESSION  
    // ======================================  

    if (!req.session) {  

        throw new Error(  
            "Session middleware is not configured."  
        );  

    }  

    // Regenerate session to prevent session fixation.  
    await new Promise((resolve, reject) => {  

        req.session.regenerate(error => {  

            if (error) {  
                return reject(error);  
            }  

            resolve();  

        });  

    });  

    // Store authenticated staff identity.  
    req.session.staffId = staffId;  

    // Save session before sending successful response.  
    await new Promise((resolve, reject) => {  

        req.session.save(error => {  

            if (error) {  
                return reject(error);  
            }  

            resolve();  

        });  

    });  

    // ======================================  
    // UPDATE LOGIN RECORD  
    // ======================================  

    await pool.query(`  
        UPDATE goreale_staff_auth  
        SET  
            failed_attempts = 0,  
            locked_until = NULL,  
            last_login = NOW(),  
            updated_at = NOW()  
        WHERE staff_id = $1  
    `, [staffId]);  

    // ======================================  
    // LOGIN SUCCESS  
    // ======================================  

    return res.status(200).json({  

        success: true,  

        setupRequired: false,  

        mustChangePin: false,  

        staffId: staffId,  

        redirect: "/staff-dashboard.html",  

        message: "Staff login successful."  

    });  

} catch (error) {  

    console.error(  
        "STAFF LOGIN ROUTE ERROR:",  
        error  
    );  

    return res.status(500).json({  

        success: false,  

        message: "A server error occurred during staff login."  

    });  

}

});

// ==========================================
// STAFF FIRST-TIME PIN SETUP
// POST /api/staff/setup-pin
//
// Verifies temporary Start Key
// Creates permanent PIN
// Marks Start Key as used
// Updates authentication database
// Establishes staff session
// ==========================================

app.post("/api/staff/setup-pin", async (req, res) => {

let client;  
let transactionOpen = false;  

try {  

    const staffId = String(req.body.staffId || "")  
        .trim()  
        .toUpperCase();  

    const temporaryPin = String(req.body.temporaryPin || "").trim();  

    const newPin = String(req.body.newPin || "").trim();  

    const confirmPin = String(req.body.confirmPin || "").trim();  


    // ======================================  
    // VALIDATE INPUT  
    // ======================================  

    if (!/^GAI[A-Z0-9]{7}$/.test(staffId)) {  

        return res.status(400).json({  
            success: false,  
            message: "Enter a valid Staff ID."  
        });  

    }  

    if (!/^\d{6}$/.test(temporaryPin)) {  

        return res.status(400).json({  
            success: false,  
            message: "Enter your six-digit temporary Start Key."  
        });  

    }  

    if (!/^\d{6}$/.test(newPin)) {  

        return res.status(400).json({  
            success: false,  
            message: "Your new PIN must contain exactly six digits."  
        });  

    }  

    if (newPin !== confirmPin) {  

        return res.status(400).json({  
            success: false,  
            message: "Your new PIN entries do not match."  
        });  

    }  

    if (newPin === temporaryPin) {  

        return res.status(400).json({  
            success: false,  
            message: "Your new PIN must be different from your temporary Start Key."  
        });  

    }  


    // ======================================  
    // CONNECT TO DATABASE  
    // ======================================  

    client = await pool.connect();  

    await client.query("BEGIN");  

    transactionOpen = true;  


    // ======================================  
    // FETCH AND LOCK STAFF AUTH RECORD  
    // ======================================  

    const result = await client.query(`  
        SELECT  
            s.staff_id,  
            s.full_name,  
            s.role,  
            s.status,  
            s.deregistered_at,  

            a.start_key_hash,  
            a.start_key_expires_at,  
            a.start_key_used_at,  
            a.must_change_pin,  
            a.failed_attempts,  
            a.locked_until  

        FROM goreale_staff s  

        INNER JOIN goreale_staff_auth a  
            ON a.staff_id = s.staff_id  

        WHERE s.staff_id = $1  

        FOR UPDATE OF a  
    `, [staffId]);  


    if (result.rows.length === 0) {  

        await client.query("ROLLBACK");  
        transactionOpen = false;  

        return res.status(401).json({  
            success: false,  
            message: "Invalid Staff ID or temporary Start Key."  
        });  

    }  


    const staff = result.rows[0];  


    // ======================================  
    // CHECK STAFF ACCOUNT STATUS  
    // ======================================  

    if (  
        String(staff.status).toLowerCase() !== "active" ||  
        staff.deregistered_at  
    ) {  

        await client.query("ROLLBACK");  
        transactionOpen = false;  

        return res.status(403).json({  
            success: false,  
            message: "Your staff account is inactive."  
        });  

    }  


    // ======================================  
    // CHECK FIRST-TIME SETUP STATUS  
    // ======================================  

    if (staff.must_change_pin !== true) {  

        await client.query("ROLLBACK");  
        transactionOpen = false;  

        return res.status(409).json({  
            success: false,  
            message: "Your permanent PIN has already been created. Please log in."  
        });  

    }  


    // ======================================  
    // CHECK ACCOUNT LOCK  
    // ======================================  

    if (  
        staff.locked_until &&  
        new Date(staff.locked_until) > new Date()  
    ) {  

        await client.query("ROLLBACK");  
        transactionOpen = false;  

        return res.status(423).json({  
            success: false,  
            message: "Too many failed attempts. Please try again later."  
        });  

    }  


    // ======================================  
    // CHECK START KEY AVAILABILITY  
    // ======================================  

    if (  
        !staff.start_key_hash ||  
        staff.start_key_used_at ||  
        !staff.start_key_expires_at ||  
        new Date(staff.start_key_expires_at) <= new Date()  
    ) {  

        await client.query("ROLLBACK");  
        transactionOpen = false;  

        return res.status(403).json({  
            success: false,  
            message: "Your temporary Start Key is invalid, expired, or already used. Contact the administrator."  
        });  

    }  


    // ======================================  
    // VERIFY TEMPORARY START KEY  
    // ======================================  

    const validTemporaryPin = await bcrypt.compare(  
        temporaryPin,  
        staff.start_key_hash  
    );  


    if (!validTemporaryPin) {  

        await client.query(`  
            UPDATE goreale_staff_auth  

            SET  
                failed_attempts = failed_attempts + 1,  

                locked_until = CASE  
                    WHEN failed_attempts + 1 >= 5  
                    THEN NOW() + INTERVAL '15 minutes'  
                    ELSE locked_until  
                END,  

                updated_at = NOW()  

            WHERE staff_id = $1  
        `, [staffId]);  


        await client.query("COMMIT");  
        transactionOpen = false;  

        return res.status(401).json({  
            success: false,  
            message: "Incorrect Staff ID or temporary Start Key."  
        });  

    }  


    // ======================================  
    // HASH NEW PERMANENT PIN  
    // ======================================  

    const newPinHash = await bcrypt.hash(  
        newPin,  
        12  
    );  


    // ======================================  
    // SAVE PERMANENT PIN  
    // CONSUME TEMPORARY START KEY  
    // ======================================  

    const update = await client.query(`  
        UPDATE goreale_staff_auth  

        SET  
            pin_hash = $1,  

            must_change_pin = FALSE,  

            start_key_used_at = NOW(),  

            failed_attempts = 0,  

            locked_until = NULL,  

            last_login = NOW(),  

            updated_at = NOW()  

        WHERE staff_id = $2  

          AND must_change_pin = TRUE  

          AND start_key_used_at IS NULL  

          AND start_key_expires_at > NOW()  

        RETURNING staff_id  
    `, [newPinHash, staffId]);  


    if (update.rowCount !== 1) {  

        await client.query("ROLLBACK");  
        transactionOpen = false;  

        return res.status(409).json({  
            success: false,  
            message: "PIN setup could not be completed. Your Start Key may have expired or already been used."  
        });  

    }  


    // ======================================  
    // COMMIT DATABASE TRANSACTION  
    // ======================================  

    await client.query("COMMIT");  

    transactionOpen = false;  


    // ======================================  
    // CREATE FRESH STAFF SESSION  
    // ======================================  

    req.session.regenerate((error) => {  

        if (error) {  

            console.error(  
                "STAFF PIN SESSION ERROR:",  
                error  
            );  

            return res.status(500).json({  
                success: false,  
                pinCreated: true,  
                message: "Your permanent PIN was saved. Please log in using your new PIN."  
            });  

        }  


        req.session.staffId = staff.staff_id;  

        req.session.staff = {  

            staffId: staff.staff_id,  

            fullName: staff.full_name,  

            role: staff.role  

        };  


        // ==================================  
        // SAVE STAFF SESSION  
        // ==================================  

        req.session.save((saveError) => {  

            if (saveError) {  

                console.error(  
                    "STAFF PIN SESSION SAVE ERROR:",  
                    saveError  
                );  

                return res.status(500).json({  
                    success: false,  
                    pinCreated: true,  
                    message: "Your permanent PIN was saved. Please log in using your new PIN."  
                });  

            }  


            // ==================================  
            // SUCCESS  
            // ==================================  

            return res.status(200).json({  

                success: true,  

                mustChangePin: false,  

                message: "Your permanent PIN has been created successfully.",  

                redirect: "/staff-dashboard.html",  

                staff: req.session.staff  

            });  

        });  

    });  


} catch (error) {  

    if (client && transactionOpen) {  

        await client.query("ROLLBACK").catch(() => {});  

    }  

    console.error(  
        "STAFF FIRST-TIME PIN SETUP ERROR:",  
        error  
    );  

    return res.status(500).json({  
        success: false,  
        message: "A server error occurred during PIN setup."  
    });  

} finally {  

    if (client) {  
        client.release();  
    }  

}

});
// ==========================================
// GET STAFF SESSION AND COMPLETE PROFILE
// GET /api/staff/me
// ==========================================

app.get("/api/staff/me", requireStaff, async (req, res) => {

    try {

        const staffId = req.session.staffId;

        if (!staffId) {
            return res.status(401).json({
                success: false,
                message: "Staff authentication required."
            });
        }

        const result = await pool.query(`
            SELECT
                s.staff_id,
                s.full_name,
                s.gender,
                s.dob,
                s.role,
                s.status,
                s.created_at,
                s.deregistered_at,
                a.must_change_pin

            FROM goreale_staff s

            INNER JOIN goreale_staff_auth a
                ON a.staff_id = s.staff_id

            WHERE s.staff_id = $1

            LIMIT 1
        `, [staffId]);

        if (result.rows.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Staff profile not found."
            });

        }

        const staff = result.rows[0];

        if (
            String(staff.status).toLowerCase() !== "active" ||
            staff.deregistered_at
        ) {

            return res.status(403).json({
                success: false,
                message: "Your staff account is inactive or unavailable."
            });

        }

        req.session.mustChangePin =
            staff.must_change_pin === true;

        return res.status(200).json({

            success: true,

            mustChangePin:
                staff.must_change_pin === true,

            staff: {

                staff_id: staff.staff_id,

                staffId: staff.staff_id,

                full_name: staff.full_name,

                fullName: staff.full_name,

                gender: staff.gender,

                dob: staff.dob,

                date_of_birth: staff.dob,

                role: staff.role,

                position: staff.role,

                status: staff.status,

                employment_status: staff.status,

                created_at: staff.created_at,

                registration_date: staff.created_at,

                deregistered_at: staff.deregistered_at

            }

        });

    } catch (error) {

        console.error(
            "STAFF PROFILE ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve staff profile."
        });

    }

});









// ==========================================
// STAFF LOGOUT
// POST /api/staff/logout
// ==========================================

app.post("/api/staff/logout", requireStaff, (req, res) => {

    req.session.destroy(error => {

        if (error) {
            console.error("STAFF LOGOUT ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to log out."
            });
        }

        res.clearCookie("connect.sid");

        return res.json({
            success: true,
            message: "You have logged out successfully."
        });

    });
});


// =====================================================
// CHANGE STAFF PIN
// POST /api/staff/change-pin
// =====================================================

app.post(
    "/api/staff/change-pin",
    requireStaff,
    async (req, res) => {

        try {

            const staffId = req.session?.staffId;

            const {
                currentPin,
                newPin,
                confirmPin
            } = req.body || {};

            // -----------------------------------------
            // VALIDATE SESSION
            // -----------------------------------------

            if (!staffId) {
                return res.status(401).json({
                    success: false,
                    message: "Your session has expired. Please log in again."
                });
            }

            // -----------------------------------------
            // VALIDATE PIN INPUTS
            // -----------------------------------------

            if (
                typeof currentPin !== "string" ||
                typeof newPin !== "string" ||
                typeof confirmPin !== "string"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide all PIN fields."
                });
            }

            if (
                !/^[0-9]{6}$/.test(currentPin) ||
                !/^[0-9]{6}$/.test(newPin) ||
                !/^[0-9]{6}$/.test(confirmPin)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "All PINs must contain exactly six digits."
                });
            }

            if (newPin !== confirmPin) {
                return res.status(400).json({
                    success: false,
                    message: "The new PINs do not match."
                });
            }

            if (currentPin === newPin) {
                return res.status(400).json({
                    success: false,
                    message: "Your new PIN must be different from your current PIN."
                });
            }

            // -----------------------------------------
            // FETCH STAFF ACCOUNT AND AUTH RECORD
            // -----------------------------------------

            const accountResult = await pool.query(
                `
                SELECT
                    s.staff_id,
                    s.status,
                    a.pin_hash,
                    a.must_change_pin

                FROM goreale_staff s

                INNER JOIN goreale_staff_auth a
                    ON a.staff_id = s.staff_id

                WHERE s.staff_id = $1

                LIMIT 1
                `,
                [staffId]
            );

            if (accountResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Staff authentication account was not found."
                });
            }

            const account = accountResult.rows[0];

            // -----------------------------------------
            // CHECK STAFF ACCOUNT STATUS
            // -----------------------------------------

            if (
                String(account.status).toLowerCase() !== "active"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Your staff account is not active. Contact administration."
                });
            }

            // -----------------------------------------
            // CHECK EXISTING PIN HASH
            // -----------------------------------------

            if (!account.pin_hash) {
                return res.status(403).json({
                    success: false,
                    message: "Your PIN has not been activated. Contact administration."
                });
            }

            // -----------------------------------------
            // VERIFY CURRENT PIN
            // -----------------------------------------

            const pinMatches = await bcrypt.compare(
                currentPin,
                account.pin_hash
            );

            if (!pinMatches) {
                return res.status(400).json({
                    success: false,
                    message: "Your current PIN is incorrect."
                });
            }

            // -----------------------------------------
            // HASH NEW PIN
            // -----------------------------------------

            const newPinHash = await bcrypt.hash(newPin, 12);

            // -----------------------------------------
            // UPDATE STAFF AUTHENTICATION RECORD
            // -----------------------------------------

            const updateResult = await pool.query(
                `
                UPDATE goreale_staff_auth

                SET
                    pin_hash = $1,
                    must_change_pin = FALSE,
                    failed_attempts = 0,
                    locked_until = NULL,
                    updated_at = CURRENT_TIMESTAMP

                WHERE staff_id = $2

                RETURNING staff_id, must_change_pin
                `,
                [
                    newPinHash,
                    staffId
                ]
            );

            if (updateResult.rowCount !== 1) {
                return res.status(500).json({
                    success: false,
                    message: "Unable to update your PIN. Please try again."
                });
            }

            // -----------------------------------------
            // SUCCESS
            // -----------------------------------------

            return res.status(200).json({
                success: true,
                message: "Your PIN has been changed successfully.",
                mustChangePin: false
            });

        } catch (error) {

            console.error(
                "STAFF PIN CHANGE ERROR:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "A server error occurred while changing your PIN."
            });

        }

    }
);

// =====================================================
// GOREALE STAFF COMMUNICATION API
// =====================================================

// =====================================================
// PUBLIC STAFF MESSAGES
// =====================================================


// GET PUBLIC STAFF MESSAGES

app.get(
    "/api/staff/communication/public",
    requireStaff,
    async (req, res) => {

        try {

            const staffId = req.session.staffId;

            const staff = await pool.query(`
                SELECT staff_id
                FROM goreale_staff
                WHERE staff_id = $1
                AND LOWER(status) = 'active'
            `, [staffId]);

            if (!staff.rowCount) {
                return res.status(403).json({
                    success: false,
                    message: "Active staff account required."
                });
            }

            const result = await pool.query(`
                SELECT
                    m.id,
                    m.sender_staff_id,
                    m.message,
                    m.created_at,
                    s.full_name AS sender_name

                FROM staff_public_messages m

                INNER JOIN goreale_staff s
                    ON s.staff_id = m.sender_staff_id

                ORDER BY m.created_at DESC

                LIMIT 200
            `);

            return res.json({
                success: true,
                total: result.rowCount,
                messages: result.rows
            });

        } catch (error) {

            console.error("PUBLIC MESSAGES ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to load public messages."
            });

        }
    }
);


// SEND PUBLIC STAFF MESSAGE

app.post(
    "/api/staff/communication/public",
    requireStaff,
    async (req, res) => {

        try {

            const staffId = req.session.staffId;

            const message = req.body.message;

            if (
                typeof message !== "string" ||
                !message.trim() ||
                message.trim().length > 5000
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a message between 1 and 5000 characters."
                });
            }

            const staff = await pool.query(`
                SELECT staff_id
                FROM goreale_staff
                WHERE staff_id = $1
                AND LOWER(status) = 'active'
            `, [staffId]);

            if (!staff.rowCount) {
                return res.status(403).json({
                    success: false,
                    message: "Active staff account required."
                });
            }

            const result = await pool.query(`
                INSERT INTO staff_public_messages (
                    sender_staff_id,
                    message
                )
                VALUES ($1, $2)
                RETURNING *
            `, [
                staffId,
                message.trim()
            ]);

            return res.status(201).json({
                success: true,
                message: "Public message shared successfully.",
                data: result.rows[0]
            });

        } catch (error) {

            console.error("SEND PUBLIC MESSAGE ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to publish public message."
            });

        }
    }
);


// =====================================================
// 1. GET STAFF PRIVATE MESSAGES
// GET /api/staff/communication/messages
// =====================================================

app.get(
    "/api/staff/communication/messages",
    requireStaff,
    async (req, res) => {

        try {

            const staffId = req.session.staffId;

            if (!staffId) {
                return res.status(401).json({
                    success: false,
                    message: "Staff authentication required."
                });
            }

            const result = await pool.query(`
                SELECT
                    m.id,
                    m.sender_staff_id,
                    m.recipient_staff_id,
                    m.message,
                    m.created_at,

                    sender.full_name AS sender_name,

                    recipient.full_name AS recipient_name

                FROM staff_messages m

                INNER JOIN goreale_staff sender
                    ON sender.staff_id = m.sender_staff_id

                INNER JOIN goreale_staff recipient
                    ON recipient.staff_id = m.recipient_staff_id

                WHERE
                    m.sender_staff_id = $1
                    OR
                    m.recipient_staff_id = $1

                ORDER BY m.created_at DESC

                LIMIT 200

            `, [staffId]);

            return res.status(200).json({
                success: true,
                total: result.rowCount,
                messages: result.rows
            });

        } catch (error) {

            console.error("STAFF MESSAGES ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to load staff messages."
            });

        }

    }
);


// =====================================================
// 2. SEND PRIVATE STAFF MESSAGE
// POST /api/staff/communication/messages
// =====================================================

app.post(
    "/api/staff/communication/messages",
    requireStaff,
    async (req, res) => {

        try {

            const senderStaffId = req.session.staffId;

            if (!senderStaffId) {
                return res.status(401).json({
                    success: false,
                    message: "Staff authentication required."
                });
            }

            let {
                message,
                recipientStaffId
            } = req.body;

            // Validate message.
            if (
                typeof message !== "string" ||
                !message.trim() ||
                message.trim().length > 5000
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Message must contain between 1 and 5000 characters."
                });
            }

            // Normalize recipient Staff ID.
            recipientStaffId = String(
                recipientStaffId || ""
            ).trim().toUpperCase();

            if (!recipientStaffId || recipientStaffId.length > 20) {
    return res.status(400).json({
        success: false,
        message: "Please select a valid staff recipient."
    });
}

            if (recipientStaffId === senderStaffId) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot send a message to yourself."
                });
            }

            // Verify sender is active.
            const sender = await pool.query(`
                SELECT staff_id
                FROM goreale_staff
                WHERE staff_id = $1
                AND LOWER(status) = 'active'
            `, [senderStaffId]);

            if (!sender.rowCount) {
                return res.status(403).json({
                    success: false,
                    message: "Your staff account is inactive."
                });
            }

            // Verify recipient exists and is active.
            const recipient = await pool.query(`
                SELECT staff_id, full_name
                FROM goreale_staff
                WHERE staff_id = $1
                AND LOWER(status) = 'active'
            `, [recipientStaffId]);

            if (!recipient.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Recipient staff member does not exist or is inactive."
                });
            }

            // Save private message.
            const result = await pool.query(`
                INSERT INTO staff_messages (
                    sender_staff_id,
                    recipient_staff_id,
                    message
                )

                VALUES ($1, $2, $3)

                RETURNING
                    id,
                    sender_staff_id,
                    recipient_staff_id,
                    message,
                    created_at

            `, [
                senderStaffId,
                recipientStaffId,
                message.trim()
            ]);

            return res.status(201).json({
                success: true,
                message: "Private message sent successfully.",
                data: result.rows[0]
            });

        } catch (error) {

            console.error("SEND STAFF MESSAGE ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to send staff message."
            });

        }

    }
);


// =====================================================
// 3. GET ORGANIZATION ANNOUNCEMENTS
// GET /api/staff/communication/announcements
// =====================================================

app.get(
    "/api/staff/communication/announcements",
    requireStaff,
    async (req, res) => {

        try {

            const staffId = req.session.staffId;

            if (!staffId) {
                return res.status(401).json({
                    success: false,
                    message: "Staff authentication required."
                });
            }

            const staff = await pool.query(`
                SELECT staff_id
                FROM goreale_staff
                WHERE staff_id = $1
                AND LOWER(status) = 'active'
            `, [staffId]);

            if (!staff.rowCount) {
                return res.status(403).json({
                    success: false,
                    message: "Active staff account required."
                });
            }

            const result = await pool.query(`
                SELECT
                    a.id,
                    a.title,
                    a.message,
                    a.created_by,
                    a.created_at,

                    COALESCE(
                        s.full_name,
                        'GOREALE Administration'
                    ) AS author_name

                FROM staff_announcements a

                LEFT JOIN goreale_staff s
                    ON s.staff_id = a.created_by

                ORDER BY a.created_at DESC

                LIMIT 100

            `);

            return res.status(200).json({
                success: true,
                total: result.rowCount,
                announcements: result.rows
            });

        } catch (error) {

            console.error("STAFF ANNOUNCEMENTS ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to load announcements."
            });

        }

    }
);

// =====================================================
// ACTIVE STAFF DIRECTORY
// GET /api/staff/communication/staff
// =====================================================

app.get(
    "/api/staff/communication/staff",
    requireStaff,
    async (req, res) => {

        try {

            const staffId = req.session.staffId;

            const access = await pool.query(`
                SELECT staff_id
                FROM goreale_staff
                WHERE staff_id = $1
                AND LOWER(status) = 'active'
            `, [staffId]);

            if (!access.rowCount) {
                return res.status(403).json({
                    success: false,
                    message: "Active staff account required."
                });
            }

            const result = await pool.query(`
                SELECT
                    staff_id,
                    full_name,
                    role

                FROM goreale_staff

                WHERE LOWER(status) = 'active'
                AND staff_id <> $1

                ORDER BY full_name ASC
            `, [staffId]);

            return res.json({
                success: true,
                staff: result.rows
            });

        } catch (error) {

            console.error("STAFF DIRECTORY ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to load staff directory."
            });

        }
    }
);


// ==========================================
// STAFF: GET MY ASSIGNMENTS
// GET /api/staff/assignments
//
// ACCESS RULE:
// 1. Match logged-in staff ID.
// 2. Match official staff position.
// 3. Support both individual and position assignments.
// ==========================================

app.get("/api/staff/assignments", requireStaff, async (req, res) => {

    try {

        // ----------------------------------
        // 1. GET AUTHENTICATED STAFF ID
        // ----------------------------------

        const staffId =
            req.staff?.staffId ||
            req.staff?.staff_id ||
            req.session?.staffId;

        if (!staffId) {
            return res.status(401).json({
                success: false,
                message: "Staff authentication required."
            });
        }

        // ----------------------------------
        // 2. GET OFFICIAL STAFF RECORD
        // ----------------------------------

        const staffResult = await pool.query(`
            SELECT
                staff_id,
                full_name,
                role,
                status

            FROM goreale_staff

            WHERE staff_id = $1

            LIMIT 1
        `, [staffId]);

        if (!staffResult.rowCount) {
            return res.status(404).json({
                success: false,
                message: "Staff record not found."
            });
        }

        const staff = staffResult.rows[0];

        if (String(staff.status).toLowerCase() !== "active") {
            return res.status(403).json({
                success: false,
                message: "Your staff account is not active."
            });
        }

        const staffPosition = String(staff.role || "").trim();

        // ----------------------------------
        // 3. LOAD ASSIGNMENTS
        // ----------------------------------

        const result = await pool.query(`
            SELECT
                a.id,
                a.assignment_type,
                a.assignment_title,
                a.assigned_position,
                a.assigned_staff_id,

                COALESCE(
                    assigned_staff.full_name,
                    CASE
                        WHEN a.assigned_staff_id IS NULL
                        THEN 'Position-based assignment'
                        ELSE 'Staff record unavailable'
                    END
                ) AS assigned_staff_name,

                COALESCE(
                    assigner.full_name,
                    NULLIF(a.assigned_by, ''),
                    'Management'
                ) AS assigned_by_name,

                a.assigned_by,
                a.assignment_date,
                a.assignment_time,
                a.assignment_venue,
                a.assignment_description,
                a.completion_deadline,
                a.priority,
                a.status,
                a.created_at,
                a.updated_at

            FROM goreale_assignments a

            LEFT JOIN goreale_staff assigned_staff
                ON assigned_staff.staff_id = a.assigned_staff_id

            LEFT JOIN goreale_staff assigner
                ON assigner.staff_id = a.assigned_by

            WHERE

                -- Individual staff assignment
                a.assigned_staff_id = $1

                OR

                -- Position-based assignment
                LOWER(TRIM(a.assigned_position))
                    = LOWER(TRIM($2))

            ORDER BY

                CASE LOWER(a.priority)
                    WHEN 'urgent' THEN 1
                    WHEN 'high' THEN 2
                    WHEN 'normal' THEN 3
                    WHEN 'low' THEN 4
                    ELSE 5
                END,

                a.assignment_date ASC NULLS LAST,
                a.assignment_time ASC NULLS LAST,
                a.created_at DESC

        `, [staff.staff_id, staffPosition]);

        // ----------------------------------
        // 4. RETURN STAFF ASSIGNMENTS
        // ----------------------------------

        return res.json({

            success: true,

            staff: {
                staffId: staff.staff_id,
                fullName: staff.full_name,
                role: staffPosition
            },

            count: result.rowCount,

            assignments: result.rows

        });

    } catch (error) {

        console.error(
            "STAFF GET ASSIGNMENTS ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve your assignments."
        });

    }

});


// ==========================================
// STAFF: GET ASSIGNMENT DETAILS
// GET /api/staff/assignments/:id
// ==========================================

app.get(
    "/api/staff/assignments/:id",
    requireStaff,
    async (req, res) => {

        try {

            const id = Number(req.params.id);

            const staffId =
                req.staff?.staffId ||
                req.staff?.staff_id ||
                req.session?.staffId;

            if (!Number.isSafeInteger(id) || id < 1) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid assignment ID."
                });
            }

            if (!staffId) {
                return res.status(401).json({
                    success: false,
                    message: "Staff authentication required."
                });
            }

            // Get the actual logged-in staff record

            const staffResult = await pool.query(`
                SELECT
                    staff_id,
                    full_name,
                    role,
                    status

                FROM goreale_staff

                WHERE staff_id = $1

                LIMIT 1
            `, [staffId]);

            if (!staffResult.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Staff record not found."
                });
            }

            const staff = staffResult.rows[0];

            if (String(staff.status).toLowerCase() !== "active") {
                return res.status(403).json({
                    success: false,
                    message: "Staff account is inactive."
                });
            }

            // Retrieve assignment using staff ID OR position

            const result = await pool.query(`
                SELECT
                    a.*,

                    assigned_staff.full_name
                        AS assigned_staff_name,

                    COALESCE(
                        assigner.full_name,
                        NULLIF(a.assigned_by, ''),
                        'Management'
                    ) AS assigned_by_name

                FROM goreale_assignments a

                LEFT JOIN goreale_staff assigned_staff
                    ON assigned_staff.staff_id =
                       a.assigned_staff_id

                LEFT JOIN goreale_staff assigner
                    ON assigner.staff_id = a.assigned_by

                WHERE

                    a.id = $1

                    AND (

                        a.assigned_staff_id = $2

                        OR LOWER(TRIM(a.assigned_position))
                            = LOWER(TRIM($3))

                    )

                LIMIT 1

            `, [
                id,
                staff.staff_id,
                String(staff.role || "").trim()
            ]);

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Assignment not found or access denied."
                });
            }

            return res.json({
                success: true,
                assignment: result.rows[0]
            });

        } catch (error) {

            console.error(
                "STAFF ASSIGNMENT DETAILS ERROR:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve assignment details."
            });

        }

    }
);

// ==========================================
// STAFF: GET SCHEDULED MEETINGS
// GET /api/staff/meetings
// ==========================================

app.get(
    "/api/staff/meetings",
    requireStaff,
    async (req, res) => {

        try {

            const result = await pool.query(`
                SELECT
                    id,
                    meeting_title,
                    meeting_type,
                    meeting_date,
                    meeting_time,
                    meeting_venue,
                    description,
                    status,
                    created_at

                FROM goreale_meetings

                WHERE status = 'scheduled'

                ORDER BY
                    meeting_date ASC,
                    meeting_time ASC
            `);

            return res.json({

                success: true,
                meetings: result.rows

            });

        } catch (error) {

            console.error("STAFF GET MEETINGS ERROR:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve scheduled meetings."
            });

        }

    }
);


// =====================================================
// GOREALE STAFF HELPDESK MANAGEMENT API
//
// GET   /api/staff/helpdesk/tickets
// GET   /api/staff/helpdesk/tickets/:ticketNumber
// PATCH /api/staff/helpdesk/tickets/:ticketNumber
//
// AUTH: requireStaff
// DATABASE: helpdesk_tickets
// =====================================================


// =====================================================
// SHARED STAFF AUTHENTICATION CHECK
// =====================================================

async function getActiveHelpdeskStaff(req) {

    const staffId =
        req.staff?.staffId ||
        req.staff?.staff_id ||
        req.session?.staffId;

    if (!staffId) {
        return null;
    }

    const result = await pool.query(`
        SELECT
            staff_id,
            full_name,
            role,
            status

        FROM goreale_staff

        WHERE staff_id = $1

        LIMIT 1
    `, [staffId]);

    if (!result.rowCount) {
        return null;
    }

    const staff = result.rows[0];

    if (String(staff.status).toLowerCase() !== "active") {
        return null;
    }

    return staff;
}


// =====================================================
// 1. GET ALL COMMUNITY HELPDESK TICKETS
// =====================================================

app.get(
    "/api/staff/helpdesk/tickets",
    requireStaff,
    async (req, res) => {

        try {

            const staff = await getActiveHelpdeskStaff(req);

            if (!staff) {
                return res.status(401).json({
                    success: false,
                    message: "Active staff authentication required."
                });
            }

            const result = await pool.query(`
                SELECT

                    t.id,
                    t.ticket_number,
                    t.name,
                    t.email,
                    t.phone,
                    t.category,
                    t.subject,
                    t.priority,
                    t.description,
                    t.status,

                    t.staff_reply,
                    t.resolution_note,

                    t.handled_by_staff_id,

                    COALESCE(
                        s.full_name,
                        'Not yet handled'
                    ) AS handled_by_name,

                    t.responded_at,
                    t.created_at,
                    t.updated_at

                FROM helpdesk_tickets t

                LEFT JOIN goreale_staff s
                    ON s.staff_id = t.handled_by_staff_id

                ORDER BY

                    CASE LOWER(t.status)
                        WHEN 'pending' THEN 1
                        WHEN 'under_review' THEN 2
                        WHEN 'in_progress' THEN 3
                        WHEN 'resolved' THEN 4
                        WHEN 'rejected' THEN 5
                        ELSE 6
                    END,

                    CASE LOWER(t.priority)
                        WHEN 'urgent' THEN 1
                        WHEN 'high' THEN 2
                        WHEN 'normal' THEN 3
                        WHEN 'low' THEN 4
                        ELSE 5
                    END,

                    t.created_at DESC

                LIMIT 500

            `);

            return res.status(200).json({

                success: true,

                staff: {
                    staffId: staff.staff_id,
                    fullName: staff.full_name,
                    role: staff.role
                },

                total: result.rowCount,

                tickets: result.rows

            });

        } catch (error) {

            console.error(
                "STAFF HELPDESK LIST ERROR:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "Unable to load community Helpdesk tickets."
            });

        }

    }
);


// =====================================================
// 2. GET SINGLE HELPDESK TICKET
// =====================================================

app.get(
    "/api/staff/helpdesk/tickets/:ticketNumber",
    requireStaff,
    async (req, res) => {

        try {

            const staff = await getActiveHelpdeskStaff(req);

            if (!staff) {
                return res.status(401).json({
                    success: false,
                    message: "Active staff authentication required."
                });
            }

            const ticketNumber = String(
                req.params.ticketNumber || ""
            ).trim();

            if (!ticketNumber) {
                return res.status(400).json({
                    success: false,
                    message: "Ticket number is required."
                });
            }

            const result = await pool.query(`
                SELECT

                    t.id,
                    t.ticket_number,
                    t.name,
                    t.email,
                    t.phone,
                    t.category,
                    t.subject,
                    t.priority,
                    t.description,
                    t.status,

                    t.staff_reply,
                    t.resolution_note,

                    t.handled_by_staff_id,

                    COALESCE(
                        s.full_name,
                        'Not yet handled'
                    ) AS handled_by_name,

                    t.responded_at,
                    t.created_at,
                    t.updated_at

                FROM helpdesk_tickets t

                LEFT JOIN goreale_staff s
                    ON s.staff_id = t.handled_by_staff_id

                WHERE t.ticket_number = $1

                LIMIT 1

            `, [ticketNumber]);

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Helpdesk ticket not found."
                });
            }

            return res.json({

                success: true,

                ticket: result.rows[0]

            });

        } catch (error) {

            console.error(
                "STAFF HELPDESK DETAILS ERROR:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve ticket details."
            });

        }

    }
);


// =====================================================
// 3. UPDATE HELPDESK TICKET
// =====================================================

app.patch(
    "/api/staff/helpdesk/tickets/:ticketNumber",
    requireStaff,
    async (req, res) => {

        try {

            const staff = await getActiveHelpdeskStaff(req);

            if (!staff) {
                return res.status(401).json({
                    success: false,
                    message: "Active staff authentication required."
                });
            }

            const ticketNumber = String(
                req.params.ticketNumber || ""
            ).trim();

            const status = String(
                req.body.status || ""
            ).trim().toLowerCase();

            const allowedStatuses = [
                "pending",
                "under_review",
                "in_progress",
                "resolved",
                "rejected"
            ];

            if (!ticketNumber) {
                return res.status(400).json({
                    success: false,
                    message: "Ticket number is required."
                });
            }

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid ticket status."
                });
            }

            // Accept the existing frontend field name
            // and the alternative staffReply field.

            const responseValue =
                req.body.resolutionNote !== undefined
                    ? req.body.resolutionNote
                    : req.body.staffReply;

            if (
                responseValue !== undefined &&
                typeof responseValue !== "string"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid staff response."
                });
            }

            const hasResponse = responseValue !== undefined;

            const responseNote = hasResponse
                ? responseValue.trim()
                : "";

            if (responseNote.length > 10000) {
                return res.status(400).json({
                    success: false,
                    message: "Response must not exceed 10,000 characters."
                });
            }

            // Do not allow a resolved ticket without
            // a response or resolution note.

            if (
                status === "resolved" &&
                !responseNote
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a resolution note before resolving the ticket."
                });
            }

            const result = await pool.query(`
                UPDATE helpdesk_tickets

                SET

                    status = $2,

                    resolution_note = CASE
                        WHEN $3::BOOLEAN
                        THEN NULLIF($4, '')
                        ELSE resolution_note
                    END,

                    staff_reply = CASE
                        WHEN $3::BOOLEAN
                        THEN NULLIF($4, '')
                        ELSE staff_reply
                    END,

                    handled_by_staff_id = $5,

                    responded_at = CASE
                        WHEN $3::BOOLEAN
                             AND NULLIF($4, '') IS NOT NULL
                        THEN NOW()

                        ELSE responded_at
                    END,

                    updated_at = NOW()

                WHERE ticket_number = $1

                RETURNING

                    id,
                    ticket_number,
                    name,
                    email,
                    phone,
                    category,
                    subject,
                    priority,
                    description,
                    status,
                    staff_reply,
                    resolution_note,
                    handled_by_staff_id,
                    responded_at,
                    created_at,
                    updated_at

            `, [
                ticketNumber,
                status,
                hasResponse,
                responseNote,
                staff.staff_id
            ]);

            if (!result.rowCount) {
                return res.status(404).json({
                    success: false,
                    message: "Helpdesk ticket not found."
                });
            }

            return res.json({

                success: true,

                message: "Helpdesk ticket updated successfully.",

                updatedBy: {
                    staffId: staff.staff_id,
                    fullName: staff.full_name
                },

                ticket: result.rows[0]

            });

        } catch (error) {

            console.error(
                "STAFF HELPDESK UPDATE ERROR:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "Unable to update Helpdesk ticket."
            });

        }

    }
);


// ======================================
// TRACK SUPPORT TICKET
// ======================================

app.post("/api/helpdesk/tickets/track", async (req, res) => {
    try {
        const { ticketNumber, email } = req.body;

        if (!ticketNumber?.trim() || !email?.trim()) {
            return res.status(400).json({
                success: false,
                message: "Ticket number and email are required."
            });
        }

        const result = await pool.query(
            `SELECT
                ticket_number,
                subject,
                category,
                priority,
                status,
                admin_reply,
                responded_at,
                created_at,
                updated_at
             FROM helpdesk_tickets
             WHERE ticket_number = $1
             AND email = $2`,
            [
                ticketNumber.trim().toUpperCase(),
                email.trim().toLowerCase()
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "No matching support ticket was found. Check your ticket number and email."
            });
        }

        const ticket = result.rows[0];

        return res.json({
            success: true,
            ticket: {
                ticketNumber: ticket.ticket_number,
                subject: ticket.subject,
                category: ticket.category,
                priority: ticket.priority,
                status: ticket.status,

                // Administrator response
                adminReply: ticket.admin_reply,
                respondedAt: ticket.responded_at,

                // Ticket dates
                createdAt: ticket.created_at,
                updatedAt: ticket.updated_at
            }
        });

    } catch (error) {
        console.error("Helpdesk tracking error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to track your request at this time."
        });
    }
});

// ======================================
// PUBLIC APPROVED PARTNERS API
// READ-ONLY DIRECTORY
// ======================================

app.get("/api/partners", async (req, res) => {

    try {

        const result = await pool.query(`
            SELECT
                serial_identifier,
                full_name,
                organisation,
                country,
                collaboration_types,
                interests,
                submitted_at,
                created_at
            FROM collaboration_applications
            WHERE status = 'approved'
            ORDER BY
                COALESCE(submitted_at, created_at) DESC,
                id DESC
        `);

        res.set("Cache-Control", "no-store");

        return res.status(200).json({
            success: true,
            total: result.rows.length,
            partners: result.rows
        });

    } catch (error) {

        console.error("Partners API error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve approved partners."
        });

    }

});

// ======================================
// GOREALE PARTNER VERIFICATION API
// PUBLIC READ-ONLY VERIFICATION
// ======================================

app.post("/api/partners/verify", async (req, res) => {

    try {

        const partnerID = String(req.body.partnerID || "")
            .trim()
            .toUpperCase();

        // Validate partner identification format
        if (!/^GAIUSIN-\d{4,}$/.test(partnerID)) {

            return res.status(400).json({
                success: false,
                verified: false,
                message: "Please enter a valid GOREALE Partner ID."
            });

        }

        // Check the official PostgreSQL database
        const result = await pool.query(`
            SELECT
                serial_identifier,
                full_name,
                organisation,
                country,
                status,
                submitted_at
            FROM collaboration_applications
            WHERE UPPER(serial_identifier) = $1
            AND status = 'approved'
            LIMIT 1
        `, [partnerID]);

        res.set("Cache-Control", "no-store");

        // Partner not found or not approved
        if (result.rowCount === 0) {

            return res.status(404).json({
                success: true,
                verified: false,
                message: "This Partner ID could not be verified. It may be invalid or not currently approved."
            });

        }

        const partner = result.rows[0];

        // Successful verification
        return res.status(200).json({

            success: true,
            verified: true,

            message: "Official GOREALE partner successfully verified.",

            partner: {
                partnerID: partner.serial_identifier,
                fullName: partner.full_name,
                organisation: partner.organisation,
                country: partner.country,
                status: "Approved",
                submittedAt: partner.submitted_at
            }

        });

    } catch (error) {

        console.error(
            "Partner verification error:",
            error
        );

        return res.status(500).json({
            success: false,
            verified: false,
            message: "Partner verification is temporarily unavailable. Please try again later."
        });

    }

});

// ======================================
// HEALTH CHECK
// ======================================

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        service: "GOREALE Agricultural Innovators",
        status: "online"
    });
});

// ======================================
// ERROR HANDLER
// ======================================

app.use((error, req, res, next) => {
    console.error(error);

    res.status(500).json({
        success: false,
        message: "An unexpected server error occurred."
    });
});

// ======================================
// BACKEND ROOT ROUTE
// ======================================

app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "GOREALE Agricultural Innovators Backend is running.",
        status: "LIVE",
        service: "GOREALE API"
    });
});

// ======================================
// START SERVER
// ======================================

async function startServer() {

    try {

        // Verify PostgreSQL connection.
        await pool.query("SELECT NOW()");

        // Initialize all GOREALE database tables.
        await initializeDatabase();

        // Start server only after database initialization.
        app.listen(PORT, () => {

            console.log("----------------------------------");
            console.log("GOREALE SERVER STARTED");
            console.log("Port:", PORT);
            console.log("Database: PostgreSQL");
            console.log(`Admin: http://localhost:${PORT}/admin.html`);
            console.log("----------------------------------");

        });

    } catch (error) {

        console.error("SERVER STARTUP FAILED:", error);

        process.exit(1);
    }
}

startServer();



