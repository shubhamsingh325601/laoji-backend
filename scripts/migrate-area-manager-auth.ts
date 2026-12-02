import 'dotenv/config';
import { Pool } from 'pg';
import * as bcrypt from 'bcryptjs';

async function main() {
  const connStr = process.env.MIGRATIONS_DATABASE_URL || process.env.DATABASE_URL;
  if (!connStr) {
    console.error('No DATABASE_URL configured');
    process.exit(1);
  }
  const pool = new Pool({ connectionString: connStr });
  console.log('Connecting to database for Area Manager migrations...');

  await pool.query(`
    -- Ensure area_managers has password_hash and service_area_id
    ALTER TABLE area_managers ADD COLUMN IF NOT EXISTS password_hash text;
    ALTER TABLE area_managers ADD COLUMN IF NOT EXISTS service_area_id uuid;

    -- Ensure banners has service_area_id and pincode for area scoping
    ALTER TABLE banners ADD COLUMN IF NOT EXISTS service_area_id uuid;
    ALTER TABLE banners ADD COLUMN IF NOT EXISTS pincode varchar(20);

    -- Try adding area_manager to user_role enum if it exists
    DO $$ BEGIN
      ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'area_manager';
    EXCEPTION
      WHEN duplicate_object THEN null;
      WHEN undefined_object THEN null;
    END $$;
  `);

  console.log('Columns and types added successfully.');

  // Set default password for existing area managers if password_hash is null
  const { rows } = await pool.query(`SELECT id, email, phone, name, password_hash FROM area_managers`);
  console.log(`Found ${rows.length} existing area manager(s).`);

  const defaultHash = await bcrypt.hash('Laoji@123', 10);
  for (const m of rows) {
    if (!m.password_hash) {
      await pool.query(
        `UPDATE area_managers SET password_hash = $1 WHERE id = $2`,
        [defaultHash, m.id],
      );
      console.log(`Updated default password for Area Manager: ${m.email} / ${m.phone} (default: Laoji@123)`);
    }
  }

  // Ensure default Area Manager exists for Sangod 325601
  if (rows.length === 0) {
    const res = await pool.query(`
      INSERT INTO area_managers (name, email, phone, pincode, is_active, password_hash)
      VALUES ('Sangod Area Operations', 'areamanager.sangod@laojionline.com', '8005803078', '325601', true, $1)
      RETURNING *
    `, [defaultHash]);
    console.log('Created default Sangod Area Manager:', res.rows[0].email);
  }

  await pool.end();
  console.log('Area Manager migration completed successfully.');
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
