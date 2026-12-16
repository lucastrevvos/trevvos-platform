# Trevvos Commerce — TC-005.1 local visual preview

Node.js 24. In this directory run:

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:5174. The preview is deliberately loopback-only. It is a functional, synthetic in-memory UI for design acceptance, not an authenticated release. No API calls, real accounts, storage, Neon access, or cloud deployment. Reload resets data.

Try creating an organization, creating a product with a variant, adding another variant, editing prices, receiving and issuing stock, checking movement history and switching organizations. Duplicate SKU, invalid amount and insufficient stock are rejected by the demo adapter. The adapter is not the security authority. Backend behavior was previously tested independently.

Next: guarded local integration using real Commerce endpoints and synthetic accounts, browser identity/session design, accessibility and browser E2E, deployment review. No production token pasted into browser, no client storage for credentials. Do not deploy this demo as the commercial application.

Build: npm run build. Exact locked React and TypeScript/Vite versions taken from the current Trevvos web and backend locks, with lucide-react from the existing KM One landing. The first older toolchain failed audit and was replaced. CI validates npm ci, tests, build and full dependency audit; do not use the preview until CI passes. Existing frontend apps untouched.
