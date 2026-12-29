# Use Neon Stack with Drizzle ORM

We use Neon Lakebase Postgres for the relational database, Drizzle ORM for schema and queries, Neon Auth for administrator authentication, and Neon Object Storage for **Candidate** photos.

## Considered Options

- **SQLite / local disk storage**: simpler locally, but breaks down on serverless deployments and loses built-in branching.
- **Env-configured single-admin password + custom cookie**: minimal setup, rejected in favor of Neon Auth to keep auth managed and aligned with the rest of the Neon branch.
- **External S3 / R2 storage**: rejected so database rows and candidate photos branch together on Neon Object Storage.

## Consequences

- Because the app allows only a single **Admin** account, the account is created manually in the Neon Console with the `admin` role. The app has no public sign-up flow, and every admin page and mutation verifies the authenticated user has `role === "admin"`.
