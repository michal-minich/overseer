#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const failures = [];
const notes = [];

function fail(message) {
  failures.push(message);
}

function note(message) {
  notes.push(message);
}

function getTrackedFiles() {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  return output.split('\0').filter(Boolean);
}

function readText(file) {
  const absolutePath = resolve(root, file);
  const stats = statSync(absolutePath);
  if (stats.size > 1024 * 1024) {
    return null;
  }

  try {
    return readFileSync(absolutePath, 'utf8');
  } catch {
    return null;
  }
}

function findLineNumber(text, needle) {
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].includes(needle)) {
      return index + 1;
    }
  }

  return null;
}

const trackedFiles = getTrackedFiles();

const forbiddenTrackedPaths = [
  '.env',
  '.env.local',
  '.env.vercel.local',
  '.overseer/state.json',
  '.overseer/setup-state.json',
];

const forbiddenTrackedPrefixes = [
  '.overseer/',
  '.venv/',
  '.vercel/',
  'Ef/',
  'dist/',
];

for (const file of trackedFiles) {
  if (forbiddenTrackedPaths.includes(file)) {
    fail(`tracked local/private file: ${file}`);
  }

  if (forbiddenTrackedPrefixes.some((prefix) => file.startsWith(prefix))) {
    fail(`tracked generated or local-only path: ${file}`);
  }
}

const requiredGitignoreEntries = [
  '.env',
  '.env.local',
  '.env*.local',
  '.overseer/',
  'Ef/',
  '.venv/',
  'dist/',
  '.vercel/',
];

const gitignore = readFileSync(resolve(root, '.gitignore'), 'utf8');
for (const entry of requiredGitignoreEntries) {
  if (!gitignore.split(/\r?\n/).includes(entry)) {
    fail(`missing .gitignore entry: ${entry}`);
  }
}

const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
if (packageJson.private !== true) {
  fail('package.json should keep "private": true for now');
} else {
  note('package.json keeps "private": true (npm publish blocked, public Git repo still fine).');
}

if (!trackedFiles.includes('.env.example')) {
  fail('missing tracked public env example: .env.example');
}

if (!trackedFiles.includes('.env.vercel.local.example')) {
  fail('missing tracked Vercel env example: .env.vercel.local.example');
}

const forbiddenContentNeedles = [
  '/Users/',
];

const privateDataFilePattern = /(?:^|\/)(?:demo|demos|sample|samples|fixture|fixtures|data|transcript|transcripts|conversation|conversations)(?:\/|[-_.].*)/i;
const privateDataFileExtensions = new Set(['.json', '.jsonl', '.txt', '.log', '.md']);
const privateContentNeedles = [
  'role":"user"',
  'role": "user"',
  'role":"assistant"',
  'role": "assistant"',
  'prompt":',
  'message":',
  'messages":',
  'conversation":',
  'transcript":',
  'approval reason',
];

let privateDataCandidatesChecked = 0;

for (const file of trackedFiles) {
  if (file === 'scripts/public-readiness-audit.mjs') {
    continue;
  }

  const text = readText(file);
  if (text === null) {
    continue;
  }

  for (const needle of forbiddenContentNeedles) {
    const lineNumber = findLineNumber(text, needle);
    if (lineNumber !== null) {
      fail(`tracked file contains machine-specific path (${needle}) at ${file}:${lineNumber}`);
    }
  }

  const fileExtension = file.includes('.') ? `.${file.split('.').pop()}` : '';
  if (!privateDataFilePattern.test(file) || !privateDataFileExtensions.has(fileExtension)) {
    continue;
  }

  privateDataCandidatesChecked += 1;
  for (const needle of privateContentNeedles) {
    const lineNumber = findLineNumber(text, needle);
    if (lineNumber !== null) {
      fail(`tracked demo/fixture-like file may contain private session content (${needle}) at ${file}:${lineNumber}`);
      break;
    }
  }
}

if (privateDataCandidatesChecked === 0) {
  note('no tracked demo/fixture/session data files were found.');
} else {
  note(`checked ${privateDataCandidatesChecked} tracked demo/fixture-like files for obvious private session content.`);
}

const trackedPrivateEnvFiles = trackedFiles.filter((file) => file.endsWith('.local') && !file.endsWith('.example'));
if (trackedPrivateEnvFiles.length > 0) {
  fail(`tracked local env files found: ${trackedPrivateEnvFiles.join(', ')}`);
}

if (failures.length > 0) {
  console.error('[audit:public] FAILED');
  for (const message of failures) {
    console.error(`- ${message}`);
  }
  process.exit(1);
}

console.log('[audit:public] OK');
for (const message of notes) {
  console.log(`- ${message}`);
}
console.log(`- checked ${trackedFiles.length} tracked files for common public-repo hygiene regressions.`);
