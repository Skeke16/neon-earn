import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required when DATABASE_DRIVER=postgres.');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 5),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  statement_timeout: 15_000,
  application_name: 'neon-earn-api'
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error instanceof Error ? error.message : 'unknown error');
});

export function postgresPlaceholders(text) {
  let index = 0;
  let quote = null;
  let output = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      output += char;
      if (char === quote && text[i + 1] === quote) output += text[++i];
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      output += char;
    } else if (char === '?') {
      output += '

export async function one(text, values = []) {
  const result = await query(text, values);
  return result.rows[0] || null;
}

export async function many(text, values = []) {
  const result = await query(text, values);
  return result.rows;
}

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work({
      query: (text, values = []) => client.query(postgresPlaceholders(text), values),
      one: async (text, values = []) => {
        const response = await client.query(postgresPlaceholders(text), values);
        return response.rows[0] || null;
      },
      many: async (text, values = []) => {
        const response = await client.query(text, values);
        return response.rows;
      }
    });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase() {
  await pool.end();
}
 + (++index);
    } else {
      output += char;
    }
  }
  return output;
}

export async function query(text, values = []) {
  return pool.query(postgresPlaceholders(text), values);
}

export async function one(text, values = []) {
  const result = await query(text, values);
  return result.rows[0] || null;
}

export async function many(text, values = []) {
  const result = await query(text, values);
  return result.rows;
}

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work({
      query: (text, values = []) => client.query(text, values),
      one: async (text, values = []) => {
        const response = await client.query(text, values);
        return response.rows[0] || null;
      },
      many: async (text, values = []) => {
        const response = await client.query(text, values);
        return response.rows;
      }
    });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase() {
  await pool.end();
}
