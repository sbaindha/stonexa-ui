# Database (PostgreSQL)

- `schema.sql` — Step 1 design draft (Step 2 ke liye: Company, Branch,
  Users, Roles + Step 3 masters). Abhi execute nahi hota; Step 2 me Alembic
  migrations isi design se banengi (`../backend/migrations/`).
- Poora ERD design: `../SCHEMA.md`.
- Har table `company_id` (+ jahan relevant ho `branch_id`) aur audit columns
  (`created_at/by`, `updated_at/by`) ke saath banta hai.
