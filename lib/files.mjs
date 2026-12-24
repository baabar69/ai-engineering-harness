// Writes into someone else's repository without losing their work.
//
// Everything written is remembered in .harness/manifest.json with a hash. On the next run that hash
// tells "ours and untouched" (safe to update) from "edited" and "was already here" (left alone).
// Nothing reaches the disk until apply().

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

export const MANIFEST = '.harness/manifest.json';

const unix = (text) => text.replace(/\r\n/g, '\n');
const hashOf = (text) => createHash('sha256').update(unix(text)).digest('hex').slice(0, 16);

export class Changes {
  constructor(root, { force = false } = {}) {
    this.root = root;
    this.force = force; // put back our own files that were edited or deleted
    this.done = []; // { path, group, outcome: added | updated | same | removed | kept, why }
    this.writes = new Map(); // path -> new text, or null to delete
    const known = this.read(MANIFEST);
    this.manifest = { version: '', files: {}, sections: {}, openings: {}, ...(known ? JSON.parse(known) : {}) };
  }

  read(path) {
    if (this.writes.has(path)) return this.writes.get(path);
    const file = join(this.root, path);
    return existsSync(file) ? unix(readFileSync(file, 'utf8')) : null;
  }

  // A folder such as .claude can be a link to the person's home. Those stay untouched.
  leavesRepository(path) {
    let folder = join(this.root, path);
    while (!existsSync(folder)) folder = dirname(folder);
    const real = realpathSync(folder);
    const root = realpathSync(this.root);
    return real !== root && !real.startsWith(root + sep);
  }

  note(path, group, outcome, why = '') {
    this.done.push({ path, group, outcome, why });
  }

  // A whole file that belongs to the harness.
  file(path, text, group) {
    const now = this.read(path);
    const known = this.manifest.files[path];
    if (this.leavesRepository(path)) return this.note(path, group, 'kept', 'it is a link to a place outside this repository');
    if (now !== text) {
      const force = known && this.force;
      if (now === null && known && !force) return this.note(path, group, 'kept', 'you deleted it');
      if (now !== null && hashOf(now) !== known && !force) return this.note(path, group, 'kept', known ? 'you edited it' : 'it was already here');
      this.writes.set(path, text);
    }
    this.manifest.files[path] = hashOf(text);
    return this.note(path, group, now === text ? 'same' : now === null ? 'added' : 'updated');
  }

  // A file that is the person's from the moment it exists. It is never updated or removed.
  page(path, text, group) {
    if (this.read(path) !== null) return this.note(path, group, 'same');
    if (this.leavesRepository(path)) return this.note(path, group, 'kept', 'it is a link to a place outside this repository');
    this.writes.set(path, text);
    return this.note(path, group, 'added');
  }

  // One marked section inside a file that also holds other text.
  section(path, id, body, group, { opening = '' } = {}) {
    const text = `<!-- harness:${id}:start (edit freely: a section you have edited is not overwritten) -->\n${body.trim()}\n<!-- harness:${id}:end -->`;
    const now = this.read(path);
    const found = now?.match(sectionPattern(id))?.[0];
    const key = `${path}#${id}`;
    const known = this.manifest.sections[key];
    if (this.leavesRepository(path)) return this.note(path, group, 'kept', 'it is a link to a place outside this repository');
    if (found !== text) {
      if (!this.force && known && !found) return this.note(path, group, 'kept', 'you removed the harness section');
      if (!this.force && found && hashOf(found) !== known) return this.note(path, group, 'kept', 'you edited the harness section');
      this.writes.set(path, found ? now.replace(sectionPattern(id), () => text) : `${now === null ? opening : now.trim() ? `${now.trimEnd()}\n\n` : ''}${text}\n`);
    }
    if (now === null) this.manifest.openings[path] = hashOf(opening.trim()); // the file is ours
    this.manifest.sections[key] = hashOf(text);
    return this.note(path, group, found === text ? 'same' : now === null ? 'added' : 'updated');
  }

  // A JSON settings file. `edit` gets the data and returns the new data.
  json(path, edit, group) {
    const now = this.read(path);
    if (this.leavesRepository(path)) return this.note(path, group, 'kept', 'it is a link to a place outside this repository');
    let data;
    try {
      data = now?.trim() ? JSON.parse(now) : {};
    } catch {
      return this.note(path, group, 'kept', 'it is not valid JSON');
    }
    const next = edit(structuredClone(data));
    if (JSON.stringify(next) === JSON.stringify(data)) return this.note(path, group, 'same');
    const empty = !Object.keys(next).length;
    this.writes.set(path, empty ? null : `${JSON.stringify(next, null, now?.match(/^[ \t]+(?=")/m)?.[0] ?? 2)}\n`);
    return this.note(path, group, empty ? 'removed' : now === null ? 'added' : 'updated');
  }

  removeFile(path, group) {
    const now = this.read(path);
    const known = this.manifest.files[path];
    delete this.manifest.files[path];
    if (now === null) return undefined;
    if (hashOf(now) !== known) return this.note(path, group, 'kept', 'you edited it');
    this.writes.set(path, null);
    return this.note(path, group, 'removed');
  }

  removeSection(path, id, group) {
    const key = `${path}#${id}`;
    const known = this.manifest.sections[key];
    delete this.manifest.sections[key];
    const now = this.read(path);
    const found = now?.match(sectionPattern(id))?.[0];
    if (!found) return undefined;
    if (hashOf(found) !== known) return this.note(path, group, 'kept', 'you edited the harness section');
    const rest = now.replace(found, () => '').replace(/\n{3,}/g, '\n\n').trim();
    const ours = !rest || hashOf(rest) === this.manifest.openings[path]; // only the opening we wrote is left
    this.writes.set(path, ours ? null : `${rest}\n`);
    return this.note(path, group, 'removed');
  }

  apply() {
    const { files, sections, kb } = this.manifest;
    const empty = !Object.keys(files).length && !Object.keys(sections).length && !kb;
    const manifest = `${JSON.stringify(this.manifest, null, 2)}\n`;
    if (empty) this.writes.set(MANIFEST, null);
    else if (this.read(MANIFEST) !== manifest) this.writes.set(MANIFEST, manifest);

    for (const [path, text] of this.writes) {
      const file = join(this.root, path);
      if (text === null) {
        rmSync(file, { force: true });
        this.removeEmptyFolders(dirname(path));
      } else {
        const windows = existsSync(file) && readFileSync(file, 'utf8').includes('\r\n');
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, windows ? text.replace(/\n/g, '\r\n') : text);
      }
    }
  }

  removeEmptyFolders(path) {
    for (let folder = path; folder !== '.'; folder = dirname(folder)) {
      const full = join(this.root, folder);
      if (!existsSync(full)) continue;
      if (readdirSync(full).length) return;
      rmdirSync(full);
    }
  }
}

function sectionPattern(id) {
  return new RegExp(`<!-- harness:${id}:start[^>]*-->[\\s\\S]*?<!-- harness:${id}:end -->`);
}
