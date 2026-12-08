#!/usr/bin/env node
/**
 * Upload an APK build to this tracker (project_apks).
 *
 * Usage:
 *   node scripts/upload-apk.mjs
 *   node scripts/upload-apk.mjs --apk android/app-release-signed.apk
 *   node scripts/upload-apk.mjs --dry-run
 *   node scripts/upload-apk.mjs --help
 *
 * Env (also read from .env / .env.local):
 *   TRACKER_PAT         personal access token (tf_...)
 *   TRACKER_PROJECT_ID  project UUID (defaults to the Tracker project)
 *   TRACKER_API_URL     base URL (defaults to https://tracker.arkasodhara.tech)
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_API_URL = 'https://tracker.arkasodhara.tech';
const DEFAULT_PROJECT_ID = '5d631014-275a-4685-a5c7-08323cec330b';
const DEFAULT_APK = join(ROOT, 'android', 'app-release-signed.apk');
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const c = {
  bold: paint('1'),
  dim: paint('2'),
  red: paint('31'),
  green: paint('32'),
  yellow: paint('33'),
  cyan: paint('36'),
};

const fail = (message) => {
  console.error(`\n${c.red('✖')} ${message}\n`);
  process.exit(1);
};
const info = (message) => console.log(`${c.cyan('•')} ${message}`);
const success = (message) => console.log(`${c.green('✓')} ${message}`);

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const [, key, rawValue] = match;
    // .env files may use `KEY = "value"`; CLI env always wins.
    if (process.env[key] !== undefined) continue;
    process.env[key] = rawValue.trim().replace(/^["']|["']$/g, '');
  }
}

loadEnvFile(join(ROOT, '.env'));
loadEnvFile(join(ROOT, '.env.local'));

function printHelp() {
  console.log(`
${c.bold('Upload an APK build to the tracker')}

${c.bold('Usage')}
  node scripts/upload-apk.mjs [options]

${c.bold('Options')}
  --apk <path>        APK file (default: android/app-release-signed.apk)
  --name <filename>   Name shown in the tracker (default: arkasodhara-tracker-v<version>.apk)
  --project <uuid>    Project ID (default: TRACKER_PROJECT_ID or ${DEFAULT_PROJECT_ID})
  --api <url>         Tracker base URL (default: TRACKER_API_URL or ${DEFAULT_API_URL})
  --dry-run           Validate and print what would be uploaded
  --help, -h          Show this help

${c.bold('Environment')}
  TRACKER_PAT         Personal access token from your tracker profile
  TRACKER_PROJECT_ID  Project UUID
  TRACKER_API_URL     Tracker base URL

${c.bold('Examples')}
  TRACKER_PAT=tf_xxx node scripts/upload-apk.mjs
  TRACKER_PAT=tf_xxx node scripts/upload-apk.mjs --apk ./build/app-release.apk
`);
}

function parseArgs(argv) {
  const options = { apk: DEFAULT_APK, name: null, project: null, api: null, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--apk') {
      options.apk = argv[++i];
      if (!options.apk) fail('--apk needs a file path');
    } else if (arg === '--name') {
      options.name = argv[++i];
      if (!options.name) fail('--name needs a filename');
    } else if (arg === '--project') {
      options.project = argv[++i];
      if (!options.project) fail('--project needs a project id');
    } else if (arg === '--api') {
      options.api = argv[++i];
      if (!options.api) fail('--api needs a URL');
    } else fail(`Unknown option "${arg}" — run with --help`);
  }
  return options;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readAppVersion() {
  try {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'android', 'twa-manifest.json'), 'utf8'));
    return String(manifest.appVersionName ?? manifest.appVersion ?? '1.0.0');
  } catch {
    return '1.0.0';
  }
}

async function uploadWithFetch(apiUrl, token, projectId, apkPath, fileName) {
  const form = new FormData();
  form.append('projectId', projectId);
  form.append(
    'file',
    new Blob([readFileSync(apkPath)], { type: 'application/vnd.android.package-archive' }),
    fileName,
  );

  const response = await fetch(`${apiUrl}/api/apk/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) fail(json.error ?? `Upload failed (HTTP ${response.status})`);
  return json;
}

function uploadWithCurl(apiUrl, token, projectId, apkPath, fileName) {
  const curl = spawnSync(
    'curl',
    [
      '-sS',
      '-X',
      'POST',
      `${apiUrl}/api/apk/upload`,
      '-H',
      `Authorization: Bearer ${token}`,
      '-F',
      `projectId=${projectId}`,
      '-F',
      `file=@${apkPath};filename=${fileName};type=application/vnd.android.package-archive`,
    ],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );

  if (curl.error) fail(`curl could not start: ${curl.error.message}`);
  if (curl.status !== 0) fail((curl.stderr || curl.stdout || '').trim() || `curl failed (${curl.status})`);

  try {
    return JSON.parse(curl.stdout);
  } catch {
    fail(`Unexpected response: ${(curl.stdout || '').slice(0, 500)}`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const apkPath = resolve(process.cwd(), options.apk);
  if (!existsSync(apkPath)) fail(`APK not found: ${apkPath}`);
  if (extname(apkPath).toLowerCase() !== '.apk') fail(`Not an APK file: ${apkPath}`);

  const { size } = statSync(apkPath);
  if (size > MAX_UPLOAD_BYTES) fail(`APK is ${formatBytes(size)}; the tracker limit is 200 MB.`);

  const version = readAppVersion();
  const fileName = options.name ?? `arkasodhara-tracker-v${version}.apk`;
  const apiUrl = (options.api ?? process.env.TRACKER_API_URL ?? DEFAULT_API_URL).replace(/\/+$/, '');
  const projectId = options.project ?? process.env.TRACKER_PROJECT_ID ?? DEFAULT_PROJECT_ID;
  const token = process.env.TRACKER_PAT ?? '';

  info(`APK:     ${apkPath} (${formatBytes(size)})`);
  info(`Name:    ${fileName}`);
  info(`Project: ${projectId}`);
  info(`API:     ${apiUrl}`);

  if (options.dryRun) {
    if (!token) console.log(`${c.yellow('!')} TRACKER_PAT is not set — upload would fail.`);
    else if (!token.startsWith('tf_')) console.log(`${c.yellow('!')} TRACKER_PAT does not start with "tf_".`);
    success('Dry run — nothing uploaded.');
    return;
  }

  if (!token) {
    fail(
      'Missing TRACKER_PAT.\n\n' +
        '  Create a personal access token in your tracker profile, then add it to .env:\n' +
        '    TRACKER_PAT=tf_...\n' +
        '    TRACKER_PROJECT_ID=' +
        projectId,
    );
  }
  if (!token.startsWith('tf_')) {
    console.log(`${c.yellow('!')} TRACKER_PAT does not start with "tf_".`);
  }

  info(`Uploading ${c.bold(fileName)} → ${apiUrl}`);
  let result;
  try {
    result = await uploadWithFetch(apiUrl, token, projectId, apkPath, fileName);
  } catch (error) {
    console.log(
      `${c.yellow('!')} Direct upload failed (${error instanceof Error ? error.message : error}). Retrying with curl...`,
    );
    result = uploadWithCurl(apiUrl, token, projectId, apkPath, fileName);
  }

  success(result.message ?? 'APK uploaded');
  if (result.apk?.number) console.log(`  Build:  #${result.apk.number}`);
  const downloadUrl = result.shareUrl ?? result.url;
  if (downloadUrl) console.log(`  Link:   ${c.cyan(downloadUrl)}`);
  if (result.url && result.url !== downloadUrl) console.log(`  File:   ${result.url}`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
