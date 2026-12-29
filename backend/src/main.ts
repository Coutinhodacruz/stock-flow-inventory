import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  rawBody: true,
});

// Baseline HTTP security headers (clickjacking, MIME-sniffing, referrer & HSTS defense)
app.use(
  (
    _req: unknown,
    res: { setHeader(name: string, value: string): void },
    next: () => void,
  ) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    if (process.env.NODE_ENV === "production") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains",
      );
    }
    next();
  },
);

// Support base64 product image & supplier PDF uploads up to 10 MB while preserving rawBody for webhooks
app.useBodyParser("json", { limit: "10mb" });

app.enableCors({
  origin: process.env.FRONTEND_URL ?? "http://localhost:3000",
  credentials: true,
});

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? "0.0.0.0";

await app.listen(port, host);
