// CAD-server/server.ts

import "dotenv/config";
import prisma from "./src/config/database";

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    // Connect to database
    await prisma.$connect();
    console.log("✅ Database connected successfully");

    // Load Express app
    const app = (await import("./src/app")).default;

    // Start listening
    app.listen(PORT, () => {
      console.log(`✅ Server running at http://localhost:${PORT}`);
      console.log(`📌 Environment : ${process.env.NODE_ENV}`);
      console.log(`📌 Health check: http://localhost:${PORT}/health`);
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
