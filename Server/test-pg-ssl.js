import assert from 'node:assert/strict';
import { withoutSslMode } from './pg-ssl.js';

const base = 'postgresql://user:p%40ss@ep-example.eu-central-1.aws.neon.tech/neondb';

assert.equal(withoutSslMode(base + '?sslmode=require'), base);
assert.equal(withoutSslMode(base + '?sslmode=require&channel_binding=require'), base + '?channel_binding=require');
assert.equal(withoutSslMode(base + '?channel_binding=require&sslmode=verify-full'), base + '?channel_binding=require');
assert.equal(withoutSslMode(base + '?a=1&sslmode=prefer&b=2'), base + '?a=1&b=2');
assert.equal(withoutSslMode(base), base, 'a URL without sslmode must stay unchanged');
assert.equal(withoutSslMode(base + '?application_name=x'), base + '?application_name=x');
assert.equal(withoutSslMode(undefined), undefined);

console.log('PostgreSQL sslmode helper tests passed.');
