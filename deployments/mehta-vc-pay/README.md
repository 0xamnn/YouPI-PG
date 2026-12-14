# Mehta VC payment website

Production: https://payment.vcmehta.com. Checkout: https://payment.vcmehta.com/checkout. Merchant dashboard: https://payment.vcmehta.com/dashboard.

This standalone Cloudflare Pages application contains the live Mehta VC landing page, checkout, amount-specific UPI QR codes, app picker (Paytm, PhonePe, Google Pay and BHIM), dark and light themes, privacy/payment terms and owner-only merchant dashboard. Older app.vcmehta.com links redirect to the payment hostname while preserving their paths and queries. Existing /pay/pay_... links open their payment directly.

Payments go to the merchant's Paytm Business receiving account. The site does not hold money or automatically confirm bank settlement. A submitted transaction reference remains pending until the owner checks Paytm or bank records and records verification notes and a decision. App opening and transfer acceptance remain subject to device, app and banking policies.

## Build and checks

Use Node.js 24. No dependency installation is needed for this standalone application.

```sh
npm test
npm run build
npm run validate
```

The build embeds content hashes in asset filenames and emits dist/_worker.js, dist/_routes.json and dist/index.html. dist/server/index.js is for local tooling only. The QR encoder is adapted from the original YOUPI project. The original merchant QR and VCMEHTA brand assets are retained in web/assets.

## Automatic deployments

The workflow at ../../.github/workflows/mehta-vc-pages.yml runs the standalone tests, build and artifact validation on relevant pull requests. A push to main that changes this app or its workflow deploys to the existing mehta-vc-pay Cloudflare Pages project. A manual run on main can redeploy the current release. Other branches and fork repositories cannot deploy production through this workflow.

Add these Actions secrets in the 0xamnn/YouPI-PG repository:

| Secret | Value |
| --- | --- |
| CLOUDFLARE_ACCOUNT_ID | The account ID of the owner's existing Mehta VC Cloudflare account |
| CLOUDFLARE_API_TOKEN | An API token scoped to Account / Cloudflare Pages / Edit for that account |

Create and enter the token directly in Cloudflare and GitHub. Never commit or paste it into an issue, PR, chat, or workflow file. The production job uses the GitHub environment named production. Any configured environment approval rules still apply.

The staging script copies only the three deployment files into a fresh runner temporary directory. Wrangler runs there, outside this repository's placeholder wrangler.jsonc. Existing Pages runtime bindings, variables, database and Access policies remain managed in Cloudflare; this workflow does not apply database migrations or replace runtime settings. It never deploys the public setup template.

After deployment, a read-only check verifies the exact released app hash on the landing and checkout routes, the public profile, and that unauthenticated dashboard/admin requests are rejected or redirected to Cloudflare Access. It creates no payment, submits no reference and transfers no money.

## Runtime configuration and access

The committed wrangler.jsonc is a setup template. Keep real account/database identifiers and Access configuration in the owner's Cloudflare Pages settings or a private deployment configuration. Runtime values are DB (the existing D1 binding), ADMIN_EMAIL, CF_ACCESS_TEAM, CF_ACCESS_AUD, MERCHANT_NAME and UPI_ID. See ../../docs/CONFIGURATION.md.

Cloudflare Access must protect /dashboard, /api/admin and /api/me on both payment.vcmehta.com and the legacy app.vcmehta.com host, allowing only the configured owner email. The worker also checks Access identity before granting merchant actions. Do not enable a cookie path restriction that prevents the dashboard and APIs sharing the same login. Public checkout and customer payment links remain accessible without merchant login.

For local development, run npm run build and npm run dev. The development adapter uses a local SQLite database and a mock local identity only. It is not part of the deployment bundle. Never publish local databases or payment records. Generated bundles, credentials and local data are excluded by .gitignore.
