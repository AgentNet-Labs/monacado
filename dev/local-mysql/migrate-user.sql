-- Applied by setup.sh (idempotent).
-- The Production migration privilege set, exactly (CLAUDE.md): no DROP.
CREATE USER IF NOT EXISTS 'monacado_migrate'@'%' IDENTIFIED BY 'local-only-migrate';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES, INDEX, ALTER
  ON `monacado_phase0e2`.* TO 'monacado_migrate'@'%';
-- Prisma's migrate deploy needs nothing beyond this on the target schema.
FLUSH PRIVILEGES;
