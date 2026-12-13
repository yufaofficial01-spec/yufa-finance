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

function normalizeDriveSection(text) {
  const lines = text.split('\n');
  let inDrive = false;
  let sectionLine = -1;
  let typeLine = -1;
  let typeValue = '';
  for (let index = 0; index < lines.length; index++) {
    const section = lines[index].trim().match(/^\[([^\]]+)\]$/);
    if (section) {
      if (inDrive) break;
      inDrive = section[1].toLowerCase() === 'drive';
      if (inDrive) sectionLine = index;
      continue;
    }
    if (inDrive) {
      const type = lines[index].match(/^\s*type\s*=\s*([^\s#;]+)\s*$/i);
      if (type) {
        typeLine = index;
        typeValue = type[1].toLowerCase();
        break;
      }
    }
  }
  if (sectionLine < 0) return null;
  if (typeLine >= 0 && typeValue !== 'drive') return null;
  if (typeLine < 0) {
    // rclone config show <remote> can omit the implicit backend type.
    // This file is pinned to the drive remote name, so restore the only
    // missing required field deterministically instead of rejecting it.
    lines.splice(sectionLine + 1, 0, 'type = drive');
    return {content:lines.join('\n') + '\n',format:'ini-inferred-drive-type'};
  }
  return {content:lines.join('\n') + '\n',format:'ini'};
}

function safeFormatDiagnostics(raw) {
  const value = String(raw || '');
  const trimmed = value.trimStart();
  const first = trimmed[0] || '';
  let firstClass = 'empty';
  if (first === '[') firstClass = 'section-or-array';
  else if (first === '{') firstClass = 'json-object';
  else if (first === ':') firstClass = 'connection-string';
  else if (/[A-Za-z0-9]/.test(first)) firstClass = 'alphanumeric';
  else if (first) firstClass = 'other';
  const lines = value.split(/\r\n|\n|\r/).length;
  const driveHeader = /^\s*\[drive\]\s*$/im.test(value);
  const typeOption = /^\s*type\s*=\s*[^\s#;]+/im.test(value);
  const hasTypeDrive = /^\s*type\s*=\s*drive\s*$/im.test(value);
  const connectionString = /^\s*:drive(?:,|:)/i.test(value) || /^\s*drive,/i.test(value);
  const base64Like = /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && trimmed.length > 40;
  return {
    bytes: Buffer.byteLength(value, 'utf8'),
    lines,
    firstClass,
    driveHeader,
    typeOption,
    typeDrive: hasTypeDrive,
    connectionString,
    base64Like,
    // Option names are safe structural metadata; never emit their values.
    optionKeys: value.split(/\\r\\n|\\n|\\r/).map(line => {
      const match = line.match(/^\\s*([A-Za-z0-9_.-]+)\\s*=/);
      return match ? match[1].toLowerCase() : null;
    }).filter(Boolean).slice(0, 24)
  };
}

function normalizeDriveOptionsBody(text) {
  const lines = text.split('\\n');
  const options = [];
  let hasDriveAuthHint = false;
  let explicitType = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const match = rawLine.match(/^\\s*([A-Za-z0-9_.-]+)\\s*=\\s*(.*?)\\s*$/);
    if (!match) return null;
    const key = match[1].toLowerCase();
    const value = match[2];
    if (key === 'type') {
      explicitType = true;
      if (value.toLowerCase() !== 'drive') return null;
    }
    if (['token','client_id','service_account_file','service_account_credentials','service_account_email'].includes(key)) {
      hasDriveAuthHint = true;
    }
    options.push(rawLine);
  }
  if (!options.length || !hasDriveAuthHint) return null;
  if (explicitType) return null;
  return '[drive]\\ntype = drive\\n' + lines.join('\\n').trim() + '\\n';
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

function parseDriveConnectionString(value) {
  const input = String(value || '').trim();
  if (!input) return null;
  let index = input[0] === ':' ? 1 : 0;
  const nameStart = index;
  while (index < input.length && input[index] !== ',' && input[index] !== ':') index++;
  if (input.slice(nameStart,index).toLowerCase() !== 'drive') return null;
  if (index >= input.length) return null;

  const options = Object.create(null);
  if (input[index] === ':') {
    index++;
  } else {
    index++;
    while (index < input.length && input[index] !== ':') {
      const keyStart = index;
      while (index < input.length && /[A-Za-z0-9_.]/.test(input[index])) index++;
      const key = input.slice(keyStart,index);
      if (!key) return null;
      let valueText = 'true';
      if (input[index] === '=') {
        index++;
        if (input[index] === '"' || input[index] === "'") {
          const quote = input[index++];
          let parsed = '';
          let closed = false;
          while (index < input.length) {
            const char = input[index++];
            if (char === quote) {
              if (input[index] === quote) {
                parsed += quote;
                index++;
                continue;
              }
              closed = true;
              break;
            }
            parsed += char;
          }
          if (!closed) return null;
          valueText = parsed;
          if (index < input.length && input[index] !== ',' && input[index] !== ':') return null;
        } else {
          const valueStart = index;
          while (index < input.length && input[index] !== ',' && input[index] !== ':') index++;
          valueText = input.slice(valueStart,index);
          if (!valueText) return null;
        }
      } else if (index < input.length && input[index] !== ',' && input[index] !== ':') {
        return null;
      }
      options[key] = valueText;
      if (input[index] === ',') {
        index++;
        continue;
      }
      if (input[index] !== ':') return null;
    }
    if (input[index] !== ':') return null;
    index++;
  }
  if (input.slice(index).trim() !== '') return null;

  const lines = ['[drive]', 'type = drive'];
  for (const [key, optionValue] of Object.entries(options)) {
    lines.push(key + ' = ' + optionValue);
  }
  return lines.join('\n') + '\n';
}

function normalizeConfigContent(raw) {
  for (const candidate of configCandidates(raw)) {
    const text = candidate.text;
    const driveIni = normalizeDriveSection(text);
    if (driveIni) {
      return {content:driveIni.content,format:candidate.format + '-' + driveIni.format};
    }
    if (!/^\s*\[[^\]]+\]\s*$/m.test(text) && /^\s*type\s*=\s*drive\s*$/im.test(text)) {
      return {content:'[drive]\n' + text + '\n',format:candidate.format + '-single-remote'};
    }
    const optionBody = normalizeDriveOptionsBody(text);
    if (optionBody) return {content:optionBody,format:candidate.format + '-inferred-drive-options'};
    const connectionConfig = parseDriveConnectionString(text);
    if (connectionConfig) return {content:connectionConfig,format:candidate.format + '-connection-string'};
    const jsonConfig = jsonDriveRemote(text);
    if (jsonConfig) return {content:jsonConfig,format:candidate.format + '-json'};
  }
  const diagnostics = safeFormatDiagnostics(raw);
  throw new Error('Unsupported rclone config input. Safe format diagnostics: ' +
    JSON.stringify(diagnostics) +
    '. Provide the [drive] INI section from rclone config show drive, or an official rclone drive connection string. Config values were not printed.');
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

module.exports = { normalizeConfigContent, normalizeConfigFile, parseDriveConnectionString, normalizeDriveSection, normalizeDriveOptionsBody, safeFormatDiagnostics };
