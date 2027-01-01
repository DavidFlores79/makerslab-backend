const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const morgan = require("morgan");
const { dbConnection } = require("../database/config");
const bodyParser = require("body-parser");
const rateLimiter = require("../middlewares/rateLimitterMiddleware");
const { requestMonitor } = require("../middlewares/request-monitor.middleware");
const slowDown = require("express-slow-down");
const mongoSanitize = require("express-mongo-sanitize");
const { escapeInput } = require("../middlewares/escape-html.middleware");
const hpp = require("hpp");
const fs = require('fs');
const path = require('path');
const os = require('os');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');

require("dotenv").config();

const configurationRoutes = require("../routes/configuration.routes");
const catalogsRoutes = require("../routes/catalogs.routes");
const usersRoutes = require("../routes/users.routes");
const rolesRoutes = require("../routes/roles.routes");
const authRoutes = require("../routes/auth.routes");
const searchRoutes = require("../routes/search.routes");
const uploadRoutes = require("../routes/uploads.routes");
const modulesRoutes = require("../routes/modules.routes");
const permissionsRoutes = require("../routes/permissions.routes");
const modulePermissionRoleRoutes = require("../routes/module_permission_role.routes");
const paymentMethodRoutes = require("../routes/payment_methods.routes");
const paymentRoutes = require("../routes/payments.routes");
const paymentStatusRoutes = require("../routes/payment_statuses.routes");
const fileUpload = require("express-fileupload");
const emailRoutes = require("../routes/email.routes");
const chatRoutes = require("../routes/chat.routes");
const healthRoutes = require("../routes/health.routes");
const infoRoutes = require("../routes/info.routes");
const countriesRoutes = require("../routes/countries.routes");
const legalDocumentsRoutes = require("../routes/legal_documents.routes");
const adminRoutes = require("../routes/admin.routes");

// Ruta absoluta al directorio de logs
const logDirectory = path.join(__dirname, '../logs');

// Crear carpeta si no existe
if (!fs.existsSync(logDirectory)) {
  fs.mkdirSync(logDirectory, { recursive: true });
}

// Crear stream para guardar los logs
const accessLogStream = fs.createWriteStream(
  path.join(logDirectory, 'access.log'),
  { flags: 'a' } // 'a' = append
);

class Server {
  constructor() {
    this.app = express();
    this.port = process.env.PORT;
    
    //conectar a DB
    this.conectarDB();

    //middlewares
    this.middlewares();

    //rutas de mi aplicacion
    this.routes();
  }

  middlewares() {
    // Trust proxy - Required when behind the hosting reverse proxy
    this.app.set('trust proxy', 1);

    this.app.use(requestMonitor);

    // View engine for admin panel
    this.app.set('view engine', 'ejs');
    this.app.set('views', path.join(__dirname, '../views'));

    //directorio public
    this.app.use(express.static("public"))

    // API routes: strict Helmet defaults
    this.app.use(/^\/(api|auth|health|info)/, helmet());
    // Admin panel: relaxed CSP for AdminLTE CDN assets
    this.app.use('/admin', helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "https://cdn.jsdelivr.net", "'unsafe-inline'"],
          styleSrc: ["'self'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com", "'unsafe-inline'"],
          fontSrc: ["'self'", "https://cdn.jsdelivr.net", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:", "https://res.cloudinary.com"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }));

    // Session store for admin panel
    this.app.use(session({
      name: process.env.ADMIN_SESSION_NAME || 'makerslab_admin_sid',
      secret: process.env.SESSION_SECRET || 'changeme_use_env_in_production',
      resave: false,
      saveUninitialized: false,
      store: MongoStore.create({
        mongoUrl: process.env.MONGODB,
        collectionName: 'admin_sessions',
        ttl: 8 * 60 * 60,
        autoRemove: 'native',
      }),
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production' && process.env.HTTPS === 'true',
        sameSite: 'lax',
        maxAge: 8 * 60 * 60 * 1000,
      },
    }));
    this.app.use(compression());
    // this.app.use(
    //   morgan(process.env.NODE_ENV === "production" ? "combined" : "dev")
    // );
    this.app.use(
      morgan(process.env.NODE_ENV === "production" ? ':remote-addr - [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] ":user-agent" :response-time ms' : "dev", { stream: accessLogStream })
    );
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(rateLimiter);

    // Slow-down para penalizar ráfagas
    const speed = slowDown({
      windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
      delayAfter: Math.max(
        1,
        Math.floor(Number(process.env.RATE_LIMIT_MAX || 30) * 0.6)
      ), // empieza a penalizar al 60% de max
      delayMs: () => 500,
    });
    this.app.use(speed);

    // body parser con límites (usa express.json en lugar de duplicar bodyParser)
    this.app.use(express.json({ limit: "20mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "20mb" }));

    // sanitizers: evita Mongo query injection, XSS y param pollution
    this.app.use(mongoSanitize());
    this.app.use(escapeInput);
    this.app.use(hpp());

    this.app.use(
      fileUpload({
        useTempFiles: true,
        tempFileDir: os.tmpdir(), // Cross-platform temp directory
        createParentPath: true,
        limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
        abortOnLimit: true,
        debug: process.env.NODE_ENV !== "production", // Enable debug in dev
      })
    );
  }

  // Retry in-process instead of crashing: on shared hosting a crash loop spawns extra processes
  async conectarDB() {
    try {
      await dbConnection();
    } catch (error) {
      console.error('DB connection failed, retrying in 15s');
      setTimeout(() => this.conectarDB(), 15000);
    }
  }

  routes() {
    // Health and info endpoints (no authentication required)
    this.app.use("/health", healthRoutes);
    this.app.use("/info", infoRoutes);

    this.app.use("/api/configurations", configurationRoutes);
    this.app.use("/api/users", usersRoutes);
    this.app.use("/api/roles", rolesRoutes);
    this.app.use("/api/modules", modulesRoutes);
    this.app.use("/api/permissions", permissionsRoutes);
    this.app.use("/api/profiles", modulePermissionRoleRoutes);
    this.app.use("/auth", authRoutes);
    this.app.use("/api/search", searchRoutes);
    this.app.use("/api/upload", uploadRoutes);
    this.app.use("/api/payment-methods", paymentMethodRoutes);
    this.app.use("/api/payments", paymentRoutes);
    this.app.use("/api/payment-statuses", paymentStatusRoutes);
    this.app.use("/api/email", emailRoutes);
    this.app.use("/api/chat", chatRoutes);

    // catalogos
    this.app.use("/api/catalogs", catalogsRoutes);
    this.app.use("/api/countries", countriesRoutes);
    
    // legal documents (terms, privacy policy)
    this.app.use("/api/legal", legalDocumentsRoutes);

    // Admin panel
    this.app.use("/admin", adminRoutes);
  }

  listen() {
    const server = this.app.listen(this.port, () => {
      console.log(`API lista en el puerto ${this.port} (pid ${process.pid}, node ${process.version})`);
    });

    // Close sockets whose request never finishes so they don't pile up on the host
    const requestTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS || 120000);
    server.setTimeout(requestTimeoutMs);
    server.requestTimeout = requestTimeoutMs;
    server.headersTimeout = 30000;
    server.keepAliveTimeout = 5000;
  }
}

module.exports = Server;
