# Production Deployment

## Production Topology

- Mall MySQL remains the source of truth for stores, staff, SKU, price and inventory.
- This service uses a dedicated MySQL database named `photo_price` on the same MySQL cluster or an isolated cluster.
- `storeId`, `userId` and later `skuId` are external mall identifiers. The recognition service does not directly alter mall product or price tables.
- Product and recognition images are stored in Tencent COS and served through an HTTPS CDN or custom domain.
- Employee identity is established by WeChat `wx.login`; this service stores only the server-side `openid` mapping.
- The server owns `storeId`: a store owner creates a store and shares its rotating invite code with employees.

## Prerequisites

1. MySQL 8.0+ with UTF8MB4 and a dedicated database user.
2. A Tencent COS bucket in the intended region.
3. An HTTPS CDN/custom domain pointing at the COS bucket for WeChat client image access.
4. Environment variables from `.env.production.example` stored in the deployment platform secret manager.

Example database setup:

```sql
CREATE DATABASE photo_price CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'photo_price'@'%' IDENTIFIED BY 'replace-with-a-strong-password';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
ON photo_price.* TO 'photo_price'@'%';
FLUSH PRIVILEGES;
```

## First Deployment

```powershell
cd server
Copy-Item .env.production.example .env
# Fill in MYSQL, COS and CDN values in .env.

$env:NODE_ENV='production'
# dotenv/config loads .env by default. In a deployment platform, configure the
# same values through its secret manager instead of copying an environment file.
npm.cmd run prisma:generate
npm.cmd run db:migrate:deploy
npm.cmd run start
```

`db:migrate:deploy` only applies the committed SQL in `prisma/migrations`; it does not reset the database.

## Local Data Migration

Back up `server/data/catalog.json` and `server/uploads` before migration. With the production environment variables loaded:

```powershell
$env:NODE_ENV='production'
$env:DATA_PROVIDER='mysql'
$env:STORAGE_PROVIDER='cos'
$env:LEGACY_CATALOG_FILE='C:\backup\catalog.json'
$env:LEGACY_UPLOADS_DIR='C:\backup\uploads'
npm.cmd run migrate:local-data
```

The migration is idempotent by product, image, price and recognition IDs. Verify row counts and COS objects before changing traffic to production.

## Existing Store Binding

For a catalog that already uses a mall store identifier, log in once with the intended owner account so an employee row exists, then register the same store ID before using the mini program:

```powershell
$env:STORE_ID='001'
$env:STORE_NAME='示例门店'
$env:EMPLOYEE_ID='emp_xxxxxxxxxxxx'
npm.cmd run auth:ensure-store
```

The command creates the authentication-side store record with the existing ID and prints a new employee invite code. It does not alter product rows. The owner can share that code with other employees; every subsequent API request gets the same `storeId` from the server session.

## Mall Integration Boundary

- Resolve the authenticated employee and store through the mall backend session.
- Query official SKU price and stock through internal mall APIs.
- Submit price changes as a mall price draft or approval request; do not write mall price tables from the recognition service.
- Restrict every recognition request to the server-derived `storeId`.

## Security

- Keep COS credentials and MySQL passwords only in a secret manager, never in Git or a mini program bundle.
- Use an HTTPS `PUBLIC_BASE_URL`; WeChat production clients cannot rely on a local HTTP address.
- Set `WECHAT_APP_ID` to the production mini program AppID and keep `WECHAT_APP_SECRET` only in the server secret manager.
- Run `npm.cmd run db:migrate:deploy` before enabling the new login flow. Existing catalog rows must use a matching `Store.id`; create or migrate that store before employees bind to it.
- The client must never submit `storeId` or `userId` as authorization data. The API derives both from the bearer session.
- Configure COS/CDN access rules deliberately. The current direct URL mode assumes the CDN can serve uploaded product images. For private recognition images, add signed URL delivery before exposing them to untrusted users.
