require("dotenv").config();

const path = require("path");
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const crypto = require("crypto");

const db = require("./db");

const app = express();
const PORT = Number(process.env.PORT || 3000);

/* =========================================================
   BASIC CONFIG
========================================================= */

app.disable("x-powered-by");

app.use(
    helmet({
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false
    })
);

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));

/* =========================================================
   SESSION
========================================================= */

app.use(
    session({
        store: new SQLiteStore({
            db: "sessions.db",
            dir: path.join(__dirname, "data")
        }),

        secret:
            process.env.SESSION_SECRET ||
            "development-only-secret-change-me",

        name: "bitbybit.sid",

        resave: false,
        saveUninitialized: false,

        cookie: {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            maxAge: 1000 * 60 * 60 * 8
        }
    })
);

/* =========================================================
   CSRF
========================================================= */

function getCsrf(req) {
    if (!req.session.csrf) {
        req.session.csrf = crypto.randomBytes(24).toString("hex");
    }

    return req.session.csrf;
}

function csrf(req, res, next) {
    const safeMethods = ["GET", "HEAD", "OPTIONS"];

    if (safeMethods.includes(req.method)) {
        return next();
    }

    if (
        !req.session.csrf ||
        req.get("x-csrf-token") !== req.session.csrf
    ) {
        return res.status(403).json({
            error: "Security token missing or invalid."
        });
    }

    next();
}

app.use(csrf);

/* =========================================================
   RATE LIMITERS
========================================================= */

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false
});

const applicationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false
});

/* =========================================================
   HELPERS
========================================================= */

function clean(value, max = 500) {
    return typeof value === "string"
        ? value.trim().slice(0, max)
        : "";
}

function validUrl(value) {
    if (!value) return true;

    try {
        const url = new URL(value);

        return ["http:", "https:"].includes(url.protocol);
    } catch {
        return false;
    }
}

/* =========================================================
   AUTH MIDDLEWARE
========================================================= */

function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({
            error: "Login required."
        });
    }

    next();
}

function requireRole(role) {
    return (req, res, next) => {
        if (!req.session.userId) {
            return res.status(401).json({
                error: "Login required."
            });
        }

        const user = db
            .prepare("SELECT role FROM users WHERE id = ?")
            .get(req.session.userId);

        if (!user || user.role !== role) {
            return res.status(403).json({
                error: "Not authorized."
            });
        }

        next();
    };
}

/* =========================================================
   SYSTEM
========================================================= */

app.get("/api/csrf", (req, res) => {
    res.json({
        token: getCsrf(req)
    });
});

app.get("/api/health", (req, res) => {
    res.json({
        ok: true,
        service: "bitbybit"
    });
});

/* =========================================================
   PROGRAMS
========================================================= */

app.get("/api/programs", (req, res) => {
    try {
        const programs = db
            .prepare(`
                SELECT
                    id,
                    slug,
                    name,
                    description,
                    duration_weeks,
                    fee_paise
                FROM programs
                WHERE active = 1
                ORDER BY id ASC
            `)
            .all();

        res.json(programs);
    } catch (error) {
        console.error("GET /api/programs error:", error);

        res.status(500).json({
            error: "Unable to load programs."
        });
    }
});

app.get("/api/programs/:slug", (req, res) => {
    try {
        const slug = clean(req.params.slug, 80);

        const program = db
            .prepare(`
                SELECT
                    id,
                    slug,
                    name,
                    description,
                    duration_weeks,
                    fee_paise
                FROM programs
                WHERE slug = ?
                AND active = 1
            `)
            .get(slug);

        if (!program) {
            return res.status(404).json({
                error: "Program not found."
            });
        }

        const modules = db
            .prepare(`
                SELECT
                    id,
                    title,
                    description,
                    position
                FROM modules
                WHERE program_id = ?
                ORDER BY position
            `)
            .all(program.id);

        res.json({
            program,
            modules
        });
    } catch (error) {
        console.error("GET /api/programs/:slug error:", error);

        res.status(500).json({
            error: "Unable to load program."
        });
    }
});

/* =========================================================
   REGISTER
========================================================= */

app.post("/api/register", authLimiter, async (req, res) => {
    const name = clean(req.body.name, 120);
    const email = clean(req.body.email, 160).toLowerCase();

    const password =
        typeof req.body.password === "string"
            ? req.body.password
            : "";

    const phone = clean(req.body.phone, 30);
    const college = clean(req.body.college, 180);
    const branch = clean(req.body.branch, 100);
    const year = clean(req.body.year, 80);

    if (!name || !email || password.length < 8) {
        return res.status(400).json({
            error:
                "Name, valid email and an 8+ character password are required."
        });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
            error: "Enter a valid email."
        });
    }

    try {
        const hash = await bcrypt.hash(password, 12);

        const result = db
            .prepare(`
                INSERT INTO users
                (
                    name,
                    email,
                    phone,
                    college,
                    branch,
                    year,
                    password_hash
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
                name,
                email,
                phone,
                college,
                branch,
                year,
                hash
            );

        req.session.userId = Number(result.lastInsertRowid);

        const token = getCsrf(req);

        res.status(201).json({
            ok: true,
            csrf: token
        });
    } catch (error) {
        if (String(error.message).includes("UNIQUE")) {
            return res.status(409).json({
                error: "An account with this email already exists."
            });
        }

        console.error(error);

        res.status(500).json({
            error: "Could not create account."
        });
    }
});

/* =========================================================
   LOGIN
========================================================= */

app.post("/api/login", authLimiter, async (req, res) => {
    const email = clean(req.body.email, 160).toLowerCase();

    const password =
        typeof req.body.password === "string"
            ? req.body.password
            : "";

    const user = db
        .prepare("SELECT * FROM users WHERE email = ?")
        .get(email);

    if (
        !user ||
        !(await bcrypt.compare(password, user.password_hash))
    ) {
        return res.status(401).json({
            error: "Invalid email or password."
        });
    }

    req.session.userId = user.id;

    const token = getCsrf(req);

    res.json({
        ok: true,
        csrf: token
    });
});

/* =========================================================
   LOGOUT
========================================================= */

app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({
            ok: true
        });
    });
});

/* =========================================================
   CURRENT USER
========================================================= */

app.get("/api/me", requireAuth, (req, res) => {
    const user = db
        .prepare(`
            SELECT
                id,
                name,
                email,
                phone,
                college,
                branch,
                year,
                role,
                created_at
            FROM users
            WHERE id = ?
        `)
        .get(req.session.userId);

    res.json(user);
});

/* =========================================================
   STUDENT DASHBOARD
========================================================= */

app.get("/api/dashboard", requireAuth, (req, res) => {
    const user = db
        .prepare(`
            SELECT
                id,
                name,
                email,
                college,
                branch,
                year,
                role
            FROM users
            WHERE id = ?
        `)
        .get(req.session.userId);

    const applications = db
        .prepare(`
            SELECT
                a.id,
                a.status,
                a.goal,
                a.created_at,
                p.name program_name,
                p.slug
            FROM applications a
            JOIN programs p ON p.id = a.program_id
            WHERE a.user_id = ?
            ORDER BY a.created_at DESC
        `)
        .all(req.session.userId);

    const projects = db
        .prepare(`
            SELECT
                id,
                title,
                status,
                repo_url,
                demo_url,
                mentor_feedback,
                created_at,
                updated_at
            FROM projects
            WHERE user_id = ?
            ORDER BY updated_at DESC
        `)
        .all(req.session.userId);

    res.json({
        user,
        applications,
        projects
    });
});

/* =========================================================
   APPLICATIONS
========================================================= */

app.post(
    "/api/applications",
    requireAuth,
    applicationLimiter,
    (req, res) => {
        const programSlug = clean(req.body.program, 80);
        const goal = clean(req.body.goal, 1200);

        const program = db
            .prepare(`
                SELECT id
                FROM programs
                WHERE slug = ?
                AND active = 1
            `)
            .get(programSlug);

        if (!program || !goal) {
            return res.status(400).json({
                error:
                    "Select a valid program and describe your goal."
            });
        }

        try {
            const result = db
                .prepare(`
                    INSERT INTO applications
                    (
                        user_id,
                        program_id,
                        goal
                    )
                    VALUES (?, ?, ?)
                `)
                .run(
                    req.session.userId,
                    program.id,
                    goal
                );

            res.status(201).json({
                ok: true,
                id: result.lastInsertRowid,
                message: "Application submitted successfully."
            });
        } catch (error) {
            console.error("Application error:", error);

            res.status(500).json({
                error: "Could not submit application."
            });
        }
    }
);

/* =========================================================
   PROJECTS
========================================================= */

app.post("/api/projects", requireAuth, (req, res) => {
    const title = clean(req.body.title, 180);
    const description = clean(req.body.description, 2000);

    const programSlug = clean(req.body.program, 80);

    const repo = clean(req.body.repo_url, 500);
    const demo = clean(req.body.demo_url, 500);

    const program = db
        .prepare(`
            SELECT id
            FROM programs
            WHERE slug = ?
            AND active = 1
        `)
        .get(programSlug);

    if (!program || !title || !description) {
        return res.status(400).json({
            error:
                "Program, title and description are required."
        });
    }

    if (!validUrl(repo) || !validUrl(demo)) {
        return res.status(400).json({
            error:
                "Repository/demo links must be valid HTTP(S) URLs."
        });
    }

    const result = db
        .prepare(`
            INSERT INTO projects
            (
                user_id,
                program_id,
                title,
                description,
                repo_url,
                demo_url
            )
            VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(
            req.session.userId,
            program.id,
            title,
            description,
            repo,
            demo
        );

    res.status(201).json({
        ok: true,
        id: result.lastInsertRowid
    });
});

/* =========================================================
   CERTIFICATE VERIFICATION
========================================================= */

app.get("/api/certificate/:id", (req, res) => {
    const id = clean(req.params.id, 80);

    const certificate = db
        .prepare(`
            SELECT
                c.certificate_id,
                c.issued_at,
                c.status,
                u.name,
                p.name program_name
            FROM certificates c
            JOIN users u ON u.id = c.user_id
            JOIN programs p ON p.id = c.program_id
            WHERE c.certificate_id = ?
        `)
        .get(id);

    if (!certificate) {
        return res.status(404).json({
            valid: false,
            error: "Certificate not found."
        });
    }

    res.json({
        valid: certificate.status === "active",
        ...certificate
    });
});

/* =========================================================
   ADMIN APPLICATIONS
========================================================= */

app.get(
    "/api/admin/applications",
    requireRole("admin"),
    (req, res) => {
        const rows = db
            .prepare(`
                SELECT
                    a.id,
                    a.status,
                    a.goal,
                    a.created_at,
                    u.name,
                    u.email,
                    u.college,
                    u.branch,
                    p.name program_name
                FROM applications a
                JOIN users u ON u.id = a.user_id
                JOIN programs p ON p.id = a.program_id
                ORDER BY a.created_at DESC
            `)
            .all();

        res.json(rows);
    }
);

app.patch(
    "/api/admin/applications/:id",
    requireRole("admin"),
    (req, res) => {
        const allowed = [
            "submitted",
            "under_review",
            "accepted",
            "rejected",
            "completed"
        ];

        const status = clean(req.body.status, 30);

        if (!allowed.includes(status)) {
            return res.status(400).json({
                error: "Invalid status."
            });
        }

        const result = db
            .prepare(
                "UPDATE applications SET status = ? WHERE id = ?"
            )
            .run(status, req.params.id);

        if (!result.changes) {
            return res.status(404).json({
                error: "Application not found."
            });
        }

        res.json({
            ok: true
        });
    }
);

/* =========================================================
   ADMIN / MENTORS
========================================================= */

app.post(
    "/api/admin/mentors",
    requireRole("admin"),
    async (req, res) => {
        const name = clean(req.body.name, 120);
        const email = clean(req.body.email, 160).toLowerCase();

        const password =
            typeof req.body.password === "string"
                ? req.body.password
                : "";

        if (!name || !email || password.length < 8) {
            return res.status(400).json({
                error:
                    "Name, valid email and 8+ character password required."
            });
        }

        try {
            const hash = await bcrypt.hash(password, 12);

            const result = db
                .prepare(`
                    INSERT INTO users
                    (
                        name,
                        email,
                        password_hash,
                        role
                    )
                    VALUES (?, ?, ?, 'mentor')
                `)
                .run(name, email, hash);

            res.status(201).json({
                ok: true,
                id: result.lastInsertRowid
            });
        } catch (error) {
            if (String(error.message).includes("UNIQUE")) {
                return res.status(409).json({
                    error: "Email already exists."
                });
            }

            console.error(error);

            res.status(500).json({
                error: "Could not create mentor."
            });
        }
    }
);

app.get(
    "/api/admin/users",
    requireRole("admin"),
    (req, res) => {
        res.json(
            db
                .prepare(`
                    SELECT
                        id,
                        name,
                        email,
                        college,
                        branch,
                        year,
                        role,
                        created_at
                    FROM users
                    ORDER BY created_at DESC
                `)
                .all()
        );
    }
);

/* =========================================================
   MENTOR DASHBOARD
========================================================= */

app.get(
    "/api/mentor/dashboard",
    requireRole("mentor"),
    (req, res) => {
        const students = db
            .prepare(`
                SELECT
                    ma.id assignment_id,
                    u.id student_id,
                    u.name,
                    u.email,
                    u.college,
                    p.name program_name,
                    p.id program_id
                FROM mentor_assignments ma
                JOIN users u ON u.id = ma.student_id
                JOIN programs p ON p.id = ma.program_id
                WHERE ma.mentor_id = ?
                ORDER BY ma.created_at DESC
            `)
            .all(req.session.userId);

        const projects = db
            .prepare(`
                SELECT
                    pr.id,
                    pr.title,
                    pr.description,
                    pr.repo_url,
                    pr.demo_url,
                    pr.status,
                    u.name student_name,
                    p.name program_name,
                    pr.created_at,
                    pr.updated_at
                FROM projects pr
                JOIN users u ON u.id = pr.user_id
                JOIN programs p ON p.id = pr.program_id
                JOIN mentor_assignments ma
                    ON ma.student_id = pr.user_id
                    AND ma.program_id = pr.program_id
                WHERE ma.mentor_id = ?
                ORDER BY pr.updated_at DESC
            `)
            .all(req.session.userId);

        res.json({
            students,
            projects
        });
    }
);

/* =========================================================
   LEARNING
========================================================= */

app.get(
    "/api/learning/:slug",
    requireAuth,
    (req, res) => {
        const slug = clean(req.params.slug, 80);

        const program = db
            .prepare(`
                SELECT
                    id,
                    slug,
                    name,
                    description,
                    duration_weeks
                FROM programs
                WHERE slug = ?
                AND active = 1
            `)
            .get(slug);

        if (!program) {
            return res.status(404).json({
                error: "Program not found."
            });
        }

        const modules = db
            .prepare(`
                SELECT
                    m.id,
                    m.title,
                    m.description,
                    m.position,
                    COALESCE(mp.completed, 0) completed
                FROM modules m
                LEFT JOIN module_progress mp
                    ON mp.module_id = m.id
                    AND mp.user_id = ?
                WHERE m.program_id = ?
                ORDER BY m.position
            `)
            .all(
                req.session.userId,
                program.id
            );

        res.json({
            program,
            modules
        });
    }
);

app.post(
    "/api/learning/modules/:id/complete",
    requireAuth,
    (req, res) => {
        const id = Number(req.params.id);

        const module = db
            .prepare("SELECT id FROM modules WHERE id = ?")
            .get(id);

        if (!module) {
            return res.status(404).json({
                error: "Module not found."
            });
        }

        db.prepare(`
            INSERT INTO module_progress
            (
                user_id,
                module_id,
                completed,
                completed_at
            )
            VALUES (?, ?, 1, CURRENT_TIMESTAMP)

            ON CONFLICT(user_id, module_id)
            DO UPDATE SET
                completed = 1,
                completed_at = CURRENT_TIMESTAMP
        `).run(
            req.session.userId,
            id
        );

        res.json({
            ok: true
        });
    }
);

/* =========================================================
   CHECKOUT
========================================================= */

app.post(
    "/api/checkout/intent",
    requireAuth,
    (req, res) => {
        const slug = clean(req.body.program, 80);

        const program = db
            .prepare(`
                SELECT
                    id,
                    slug,
                    name,
                    fee_paise
                FROM programs
                WHERE slug = ?
                AND active = 1
            `)
            .get(slug);

        if (!program) {
            return res.status(404).json({
                error: "Program not found."
            });
        }

        if (program.fee_paise <= 0) {
            return res.json({
                mode: "free",
                message: "This program is currently free."
            });
        }

        return res.status(501).json({
            error:
                "Payments are not enabled in this development build.",
            mode: "payment_required",
            amount_paise: program.fee_paise
        });
    }
);

/* =========================================================
   STATIC FILES
========================================================= */

/*
   ALL FRONTEND FILES ARE INSIDE /public
*/

app.use(
    express.static(
        path.join(__dirname, "public")
    )
);

/*
   Explicit CSS route
*/

app.get("/styles.css", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "styles.css")
    );
});

/*
   Explicit JavaScript route
*/

app.get("/script.js", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "script.js")
    );
});

/* =========================================================
   HTML PAGE ROUTES
========================================================= */

app.get("/index.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "index.html")
    );
});

app.get("/about.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "about.html")
    );
});

app.get("/programs.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "programs.html")
    );
});

app.get("/apply.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "apply.html")
    );
});

app.get("/verify.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "verify.html")
    );
});

app.get("/policies.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "policies.html")
    );
});

app.get("/privacy.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "privacy.html")
    );
});

app.get("/terms.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "terms.html")
    );
});

app.get("/mentor.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "mentor.html")
    );
});

app.get("/dashboard.html", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "dashboard.html")
    );
});

/* =========================================================
   HOME
========================================================= */

app.get("/", (req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "index.html")
    );
});

/* =========================================================
   FALLBACK
========================================================= */

app.use((req, res) => {
    res.sendFile(
        path.join(__dirname, "public", "index.html")
    );
});

/* =========================================================
   ERROR HANDLER
========================================================= */

app.use((err, req, res, next) => {
    console.error("SERVER ERROR:", err);

    res.status(500).json({
        error: "Internal server error."
    });
});

/* =========================================================
   START SERVER
========================================================= */

app.listen(PORT, () => {
    console.log(
        `BitByBit running at http://localhost:${PORT}`
    );
});