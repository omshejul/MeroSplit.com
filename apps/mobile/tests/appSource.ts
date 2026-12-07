import { readdirSync, readFileSync } from 'node:fs';

const mobile = new URL('../', import.meta.url);
const modules = new URL('src/app/', mobile);

// These tests parse or execute excerpts from the real App entry and its implementation modules.
export function readAppSource(): string {
  const files = readdirSync(modules).filter(file => /\.tsx?$/.test(file)).sort();
  return [
    readFileSync(new URL('App.tsx', mobile), 'utf8'),
    ...files.map(file => readFileSync(new URL(file, modules), 'utf8')),
  ].join('\n');
}
