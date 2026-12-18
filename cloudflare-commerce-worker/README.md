# PLANET commerce backend (Cafe Bazaar first)

This is a separate Cloudflare Worker. It does not replace or share the existing OpenAI gateway.
It provides server-side accounts, a one-time welcome grant, a 100-planet catalog, a wallet,
Cafe Bazaar receipt verification and a player-to-player specimen marketplace.

## Deploy

1. Create a Cloudflare D1 database named \`planet-commerce\`.
2. Run \`npx wrangler d1 execute planet-commerce --file=schema.sql\`.
3. Apply migrations in order: `npx wrangler d1 execute planet-commerce --file=migrations/0002_profile_display_name.sql`, then `0003_specimen_market_eligibility.sql`, then `0004_galaxy_planet_identity.sql`, then `0005_vip_subscriptions.sql`, then `0006_welcome_grant_adjustment.sql`, then `0007_marketplace_commission_and_price_floor.sql`, then `0008_starter_tokens_and_world_seeds.sql`, then `0009_welcome_grant_v140.sql`, then `0010_password_resets.sql`.
3. Put the resulting D1 database ID in \`wrangler.toml\`.
4. Deploy from this directory with Wrangler.
5. Configure Worker secrets: \`AUTH_SECRET\` (random 32+ bytes), \`RESEND_API_KEY\`,
   \`BAZAAR_CLIENT_ID, BAZAAR_CLIENT_SECRET, BAZAAR_REFRESH_TOKEN\`. Configure variables: \`BAZAAR_PACKAGE_NAME\`,
   \`VERIFY_FROM_EMAIL\`, \`GOOGLE_CLIENT_ID\`, and \`ALLOWED_ORIGINS\`.
6. In Cafe Bazaar create consumables `planet_tokens_200`, `planet_tokens_500`, `planet_tokens_1000` and subscription `planet_vip_60d` with an exact 60-day period. Set all cash prices in the Bazaar console; they are not hard-coded here.\n7. Test token receipts, subscription expiry and refunds using Bazaar test accounts before production.

Never put these credentials in Git, the Android package, or chat. Do not enable token purchases
until the Worker has been deployed, D1 is migrated, the Bazaar product exists, and a real
server-verified receipt has been tested.

## API outline

- \`GET /health\`, \`GET /catalog/planets\`
- \`POST /auth/register\`, \`POST /auth/verify-email\`, \`POST /auth/login\`
- \`POST /auth/google\` (Google ID token audience and signed nonce are checked against GOOGLE_CLIENT_ID)
- Authenticated: \`GET /wallet\`, \`POST /billing/bazaar/verify\`
- Authenticated: \`POST /specimens/register\`, \`GET /collection\`
- Authenticated: \`GET /market/listings\`, \`POST /market/list\`, \`POST /market/buy\`

The server grants 20 starter tokens plus 120 welcome tokens (140 total) once per verified email/Google account. Migration 0006 adjusts legacy 20-token accounts, migration 0008 adds the separate 20-token starter grant, and migration 0009 tops up existing verified accounts to the same 140-token lifetime grant exactly once. Guest players receive 100 local-only trial tokens on each device; guest credits and planet purchases are not server-backed and are not transferable to an online account. Each star system exposes at least one 50-token starter planet; the remaining planets are priced from 100 to 1,000 tokens. It credits 200, 500 or 1,000 tokens only after server-side Cafe Bazaar validation of the matching product. Receipt hashes are unique. VIP (`planet_vip_60d`) is a server-verified 60-day subscription with a VIP badge, profile frame, 10 daily claimable tokens, 10% planet discounts and priority marketplace placement. The Worker enforces expiry and one daily claim per server date.
Marketplace sales debit the buyer, credit 95% to the seller and 5% to the creator. Planets are permanently account-bound and cannot be listed, sold or transferred. Each purchased account+planet pair receives one persistent random world seed from `/world-seed`.

## Important trust boundary

Only special creatures pass the server-side market gate: alien creatures must be strictly larger than 5 cm; Earth creatures must be at least 45 cm and marked special. Existing specimens remain non-tradable until re-registered with valid metadata; no legacy common Earth species are automatically promoted.

The first \`/specimens/register\` endpoint binds an app-submitted specimen to an account, but
cannot prove that a modified client did not fabricate its genome. Do not market this as
cheat-proof. Before enabling high-value trades, move specimen creation/claims to signed
server-issued provenance or a server-authoritative simulation.

The Android client in the current branch is connected to the account, wallet, planet and specimen-market endpoints. Local credits remain separate prototype credits and are never converted into purchased tokens. Live operation still requires the Cloudflare Worker and D1 database to be deployed.


## Native Android sign-in and payments

Native Google sign-in uses Android Credential Manager and a fresh nonce. The Worker checks the
Google ID token audience, verified email, subject and nonce before issuing a session.

Cafe Bazaar in-app billing uses Poolakey. The app stores a successful purchase token in private
app storage, asks the Worker to verify it through the official Developer API v2, and consumes
the token only after the Worker confirms the purchase. A failed network verification keeps the
receipt pending for retry.

Set these GitHub Actions repository variables under Settings → Secrets and variables → Actions → Variables:

- PLANET_GOOGLE_WEB_CLIENT_ID: Google OAuth Web application client ID; set the same value in
  the Worker variable GOOGLE_CLIENT_ID.
- PLANET_BAZAAR_RSA_PUBLIC_KEY: public RSA key registered for this app in Cafe Bazaar.

The Worker also requires D1, AUTH_SECRET, RESEND_API_KEY, VERIFY_FROM_EMAIL, GOOGLE_CLIENT_ID,
BAZAAR_CLIENT_ID, BAZAAR_CLIENT_SECRET, BAZAAR_REFRESH_TOKEN, BAZAAR_PACKAGE_NAME and
ALLOWED_ORIGINS. Complete Cafe Bazaar Developer API OAuth authorization to obtain its client
values and refresh token. Create consumables `planet_tokens_200`, `planet_tokens_500`, `planet_tokens_1000` and subscription `planet_vip_60d` before testing. The VIP subscription must be configured for 60 days in Cafe Bazaar.

Never put a Bazaar client secret, refresh token, AUTH_SECRET or Resend key in the APK or Git.
Poolakey needs Cafe Bazaar installed on the Android test device. Do not enable production
purchases until the deployed Worker validates test receipts and an end-to-end test succeeds.

## Android client and native billing

The Android asset bundle includes `planet-commerce-client.js` and `planet-commerce-ui.js`.
Player builds do not expose server configuration; maintainers set the deployed HTTPS Worker URL once in source.
Email registration and password recovery require a working Resend sender and verified email. The app is configured to use `https://planet-commerce-api.zojajiali4.workers.dev`; the Worker must be deployed at this URL before account actions are enabled. Prototype credits
remain local and are never transferred to the online wallet.

The client can sync local specimens using a per-account idempotency key, publish and cancel
listings, buy another player's specimen with a 5% creator commission, and buy one of the 100 server-priced
planets. The Worker stores specimen DNA privately and does not return it in public listings.
A pre-existing D1 database requires a migration adding `specimens.client_key`, its unique
owner/key constraint, and the `planet_ownership` table before this version of the Worker runs.

Native Google sign-in uses Android Credential Manager and a fresh nonce. The Worker checks the
Google ID token audience, verified email, subject and nonce before issuing a session.

Cafe Bazaar in-app billing uses Poolakey and the official Developer API v2 validation endpoint.
The app stores a successful purchase token in private app storage, asks the Worker to verify it,
and consumes the token only after the server confirms the purchase. A failed network verification
keeps the receipt pending for retry. The receipt hash is unique across accounts, so it cannot be
credited twice or replayed into another player's wallet.

Set these GitHub Actions repository variables under Settings → Secrets and variables → Actions → Variables:

- `PLANET_GOOGLE_WEB_CLIENT_ID`: Google OAuth Web application client ID; set the same value in
  the Worker variable `GOOGLE_CLIENT_ID`.
- `PLANET_BAZAAR_RSA_PUBLIC_KEY`: public RSA key registered for this application in Cafe Bazaar.

The Worker also requires D1, `AUTH_SECRET`, `RESEND_API_KEY`, `VERIFY_FROM_EMAIL`,
`GOOGLE_CLIENT_ID`, `BAZAAR_CLIENT_ID`, `BAZAAR_CLIENT_SECRET`,
`BAZAAR_REFRESH_TOKEN`, `BAZAAR_PACKAGE_NAME` and `ALLOWED_ORIGINS`.
Complete Cafe Bazaar Developer API OAuth authorization to obtain its client values and refresh
token. Create the three consumables and the 60-day subscription `planet_vip_60d` before testing.

Never put a Bazaar client secret, refresh token, `AUTH_SECRET` or Resend key in the APK or Git.
Poolakey requires Cafe Bazaar installed on the Android test device. Do not enable production
purchases until the deployed Worker validates test receipts and an end-to-end test succeeds.
Player-selected display names remain part of the account profile for player identity in the specimen marketplace. Planet owner names are not displayed beside planets in the galaxy viewer; planet ownership is tracked independently of the account display name.


The online catalog reproduces the deterministic 3D galaxy seed. The shared Earth home world is not sold; the first 100 non-Earth planets receive stable `market-world-NNN` IDs, and each purchased planet has one global owner. Prices come from that same planet's life potential and special-species potential, with one 50-token starter planet reserved in each star system.


Off-world specimen registration is accepted only when the authenticated account owns the corresponding stable galaxy-world ID. Earth remains a shared starter biosphere. The server determines Earth/off-world origin from the registered planet ID rather than trusting the client-supplied origin flag.


Set the Worker variable CREATOR_USER_ID to the game creator’s Planet account ID (available from the authenticated profile response). Marketplace purchases fail closed until this account exists and has a wallet. Each first-time specimen registration in a player’s personal collection grants 10 tokens once. Listings have a 50-token minimum and no application-level maximum (safe integer only). After a confirmed sale, 5% rounded to the nearest whole token goes to the creator and the remaining 95% to the seller; buyer debit, both credits, ownership transfer and ledger records run in one D1 batch.


## One-time app endpoint configuration (maintainers only)

Players must never be asked to enter a Worker URL. After deploying this Worker, set its HTTPS URL once in the app source at `CONFIGURED_API_BASE` in the root `planet-commerce-client.js`, then build and publish the app update. Leave this value empty until the real deployed URL is known; the app will show a friendly service-not-ready message and keep account actions unavailable. Never ask players to configure Cloudflare, D1, Worker bindings, or server URLs.


## کمیسیون بازار بازیکنان (مهاجرت ۰۰۱۳)

کارمزد ۵٪ هر خرید بازار در خزانهٔ داخلی پلتفرم ثبت می‌شود و ۹۵٪ به کیف پول فروشنده می‌رسد. تسویه دیگر به وجود حساب کاربریِ مدیر یا متغیر `CREATOR_USER_ID` وابسته نیست. مانده و دفترکل کارمزد در جدول‌های `platform_treasury` و `platform_treasury_ledger` نگهداری می‌شوند. پیش از استقرار نسخهٔ جدید Worker، مهاجرت `0013_platform_market_treasury.sql` را روی پایگاه D1 تولید اجرا کن.
