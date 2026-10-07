import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Static client pages and generated output, not app code.
    "library/**",
    "public/**",
    "source-assets/**",
    "lib/templates.generated.ts",
  ]),
  {
    // Review UI shows arbitrary user-uploaded / template images; next/image adds nothing there.
    files: ["components/review/**"],
    rules: { "@next/next/no-img-element": "off" },
  },
]);

export default eslintConfig;
