# MEHTA VC Payments

Personal UPI payment gateway for MEHTA VC at app.vcmehta.com. Hosting, D1 database, and Cloudflare Access belong to the Mehta VC Cloudflare account. No ChatGPT or Sites account is needed.

Customer checkout is public. Merchant access requires Cloudflare Access authentication for the email configured in ADMIN_EMAIL. The backend rejects spoofed identity headers and requires Cloudflare Access context or a verified Access token with the configured issuer and audience.

A transaction reference is a claim and remains pending until the merchant checks actual Paytm or bank records and records a decision. This app neither executes transfers nor independently confirms bank settlement.

Build: node scripts/build.mjs
Tests: node --test tests/gateway.test.mjs

The QR library is adapted from https://github.com/0xamnn/YouPI-PG. Runtime binding: DB (D1). Variables: ADMIN_EMAIL, CF_ACCESS_TEAM, CF_ACCESS_AUD. Merchant details default to MEHTA VC and paytm.s1astwf@pty.

Schema: drizzle/0000_gateway.sql. Building emits dist/_worker.js, dist/index.html, and dist/_routes.json for Pages direct upload. Configure the DB binding and Access policy before switching DNS.

Production: https://app.vcmehta.com. Dashboard: https://app.vcmehta.com/dashboard. Cloudflare Pages project: mehta-vc-pay. D1: mehta-vc-payments. Access application: MEHTA VC Merchant Dashboard. The owner-only policy allows exactly the configured owner email through the Cloudflare identity provider, with a 24-hour application session. It protects /dashboard, /api/admin and /api/me; customer routes remain public. Do not enable the Access cookie path restriction because the dashboard and API paths share authentication. HTTP-only cookies are enabled.

The committed wrangler.jsonc is a setup template. Replace its placeholder account ID, D1 database ID, owner email, Access team/audience, and receiving UPI ID in your private deployment configuration or Cloudflare Pages settings. Account-specific deployment settings are intentionally excluded from the public repository. After changes, build and upload the Pages bundle to the existing project. Runtime binding and variable changes apply on the next deployment. Do not recreate or drop the production database when deploying an update. Never treat a submitted reference as confirmed payment; verify the exact amount and reference in your receiving payment records first.

The original user-supplied Paytm merchant QR is stored in web/assets/paytm-business-qr.jpg and served at /paytm-business-qr.jpg. Both uploaded QR images were decoded locally and identify paytm.s1astwf@pty. The original QR is static; new website payment requests generate an amount-specific QR for the same receiving UPI ID. Payments remain subject to manual merchant review.


The site theme matches vcmehta.com: charcoal surfaces, cream text, coral accents, and the original VCMEHTA logo. Build-time content hashes are embedded in asset filenames so a deployment does not reuse cached CSS, JavaScript, or logo artwork from an earlier release. Paytm's original merchant QR remains unchanged.

This directory contains source, tests, schema, and public deployment configuration only. Generated worker bundles, preview databases, payment records, and credentials are excluded by `.gitignore`.
