'use strict';

const fs = require('node:fs');

function configCandidates(raw) {
  const values = [];
  const add = (value, format) => {
    const text = String(value || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (text && !values.some(item => item.text === text)) values.push({text,format});
  };
  add(raw, 'plain');
  if (!String(raw).includes('\n') && String(raw).includes('\\n')) {
    add(String(raw).replace(/\\n/g, '\n'), 'escaped-newline');
  }
  try {
    const decoded = Buffer.from(String(raw).trim(), 'base64').toString('utf8');
    if (decoded && Buffer.from(decoded, 'utf8').toString('base64').replace(/=+$/,'') === String(raw).trim().replace(/=+$/,'')) {
      add(decoded, 'base64');
      if (!decoded.includes('\n') && decoded.includes('\\n')) {
        add(decoded.replace(/\\n/g, '\n'), 'base64-escaped-newline');
      }
    }
  } catch (_) {}
  return values;
}

function hasDriveSection(text) {
  const lines = text.split('\n');
  let inDrive = false;
  let foundDrive = false;
  let foundType = false;
  for (const line of lines) {
    const section = line.trim().match(/^\[([^\]]+)\]$/);
    if (section) {
      inDrive = section[1].toLowerCase() === 'drive';
      if (inDrive) foundDrive = true;
      continue;
    }
    if (inDrive && /^type\s*=\s*drive\s*$/i.test(line)) foundType = true;
  }
  return foundDrive && foundType;
}

function jsonDriveRemote(text) {
  try {
    const parsed = JSON.parse(text);
    const remote = parsed && parsed.drive && typeof parsed.drive === 'object'
      ? parsed.drive
      : (parsed && parsed.type === 'drive' ? parsed : null);
    if (!remote || String(remote.type || '').toLowerCase() !== 'drive') return null;
    const lines = ['[drive]'];
    for (const [key,value] of Object.entries(remote)) {
      if (!/^[a-zA-Z0-9_.-]+$/.test(key)) continue;
      const encoded = value !== null && typeof value === 'object'
        ? JSON.stringify(value)
        : String(value ?? '');
      lines.push(key + ' = ' + encoded);
    }
    return lines.join('\n') + '\n';
  } catch (_) {
    return null;
  }
}

function normalizeConfigContent(raw) {
  for (const candidate of configCandidates(raw)) {
    const text = candidate.text;
    if (hasDriveSection(text)) {
      return {content:text + '\n',format:candidate.format + '-ini'};
    }
    if (!/^\s*\[[^\]]+\]\s*$/m.test(text) && /^\s*type\s*=\s*drive\s*$/im.test(text)) {
      return {content:'[drive]\n' + text + '\n',format:candidate.format + '-single-remote'};
    }
    const jsonConfig = jsonDriveRemote(text);
    if (jsonConfig) return {content:jsonConfig,format:candidate.format + '-json'};
  }
  throw new Error('Unsupported rclone config input: provide a complete [drive] INI remote, a single drive remote body, base64-encoded INI, or JSON drive remote. Values were not printed.');
}

function normalizeConfigFile(file) {
  if (!file) throw new Error('Usage: normalize-rclone-config.cjs <config-file>');
  const raw = fs.readFileSync(file, 'utf8');
  const normalized = normalizeConfigContent(raw);
  fs.writeFileSync(file, normalized.content, {encoding:'utf8',mode:0o600});
  fs.chmodSync(file,0o600);
  return normalized.format;
}

if (require.main === module) {
  try {
    const format = normalizeConfigFile(process.argv[2]);
    process.stdout.write('Rclone config normalized (' + format + '); [drive] section verified.\n');
  } catch (error) {
    process.stderr.write('::error::' + String(error && error.message || 'Rclone config normalization failed.') + '\n');
    process.exitCode = 1;
  }
}

module.exports = { normalizeConfigContent, normalizeConfigFile };
