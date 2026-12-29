import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module.js";
import { DemoService } from "../demo/demo.service.js";

async function runSeed() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ["error", "warn"],
  });

  try {
    const demoService = app.get(DemoService);
    const workspaceId = await demoService.ensureDemoWorkspaceSeeded();
    console.log(
      `Demo workspace ready! workspaceId=${workspaceId} (login via POST /auth/demo or demo.admin@stockflow.app / StockFlowDemo2027!)`,
    );
  } finally {
    await app.close();
  }
}

runSeed().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});
