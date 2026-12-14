import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
export async function migratedDatabase() {
  const db = new PGlite({extensions:{pgcrypto}})
  await db.exec(`create role authenticated; create role service_role; create role anon;
  create schema storage;
  create table storage.buckets(id text,name text,public boolean);
  create table storage.objects(bucket_id text,name text);
  create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
  create schema auth;
  create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
  grant usage on schema auth to authenticated;`)
  const dir = 'supabase/migrations'
  for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
    try {
      await db.exec(fs.readFileSync(dir + '/' + name, 'utf8'))
    } catch (error) {
      console.error(name, error.message, error.where)
      throw new Error('Migration failed')
    }
  }
  return db
}
