const mongoose = require("mongoose");

// Fail fast instead of hanging: without these, a query against a dead database waits ~10 seconds.
mongoose.set("strictQuery", true);
mongoose.set("bufferTimeoutMS", 5000);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function logDbEvents() {
  const c = mongoose.connection;
  c.on("disconnected", () => console.error(JSON.stringify({ time: new Date().toISOString(), level: "error", event: "db_disconnected" })));
  c.on("reconnected", () => console.warn(JSON.stringify({ time: new Date().toISOString(), level: "warn", event: "db_reconnected" })));
  c.on("error", (err) => console.error(JSON.stringify({ time: new Date().toISOString(), level: "error", event: "db_error", message: err.message })));
}

// Retries so a database that is still starting (or a short network blip) does not kill the process immediately.
async function connectDB({ attempts = Number(process.env.DB_CONNECT_ATTEMPTS) || 5, delayMs = 3000 } = {}) {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Copy .env.example to .env.");
  logDbEvents();
  for (let i = 1; ; i++) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        maxPoolSize: Number(process.env.MONGO_POOL_SIZE) || 10,
        // In production indexes are created deliberately with `npm run indexes`, not on every boot.
        autoIndex: process.env.NODE_ENV !== "production",
      });
      console.log("MongoDB connected");
      return;
    } catch (err) {
      console.error(`MongoDB connection attempt ${i}/${attempts} failed: ${err.message}`);
      if (i >= attempts) throw err;
      await wait(delayMs);
    }
  }
}

module.exports = connectDB;
