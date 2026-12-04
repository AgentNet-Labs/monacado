import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**"],
    /* Outbound email is held unless explicitly OPEN (SEC-1C-6). The suites
       that exercise sending opt in here; the hold's own tests pass their
       environment explicitly. */
    env: { MONACADO_EMAIL_DISPATCH_MODE: "OPEN" },
  },
});
