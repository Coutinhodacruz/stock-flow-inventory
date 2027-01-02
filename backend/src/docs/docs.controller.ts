import { Controller, Get, Header } from "@nestjs/common";
import { OPENAPI_SPEC } from "./openapi.spec.js";

const SWAGGER_UI_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>StockPulse API Docs (Swagger UI)</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>
      body { margin: 0; background: #fafafa; }
      .topbar-wrapper img { display: none; }
      .swagger-ui .topbar { background-color: #162744; }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js" crossorigin></script>
    <script>
      window.addEventListener("DOMContentLoaded", () => {
        window.ui = SwaggerUIBundle({
          url: "/openapi.json",
          dom_id: "#swagger-ui",
          deepLinking: true,
          persistAuthorization: true,
          docExpansion: "list",
          tryItOutEnabled: true,
        });
      });
    </script>
  </body>
</html>`;

@Controller()
export class DocsController {
  @Get("openapi.json")
  getOpenApiSpec() {
    return OPENAPI_SPEC;
  }

  @Get("docs")
  @Header("Content-Type", "text/html; charset=utf-8")
  getSwaggerUi(): string {
    return SWAGGER_UI_HTML;
  }
}
