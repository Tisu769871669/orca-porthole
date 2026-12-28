// 自己的设置文件。正式文件坏了就用上一次的备份，备份也坏了才回到默认值。
import nodeFs from 'node:fs';
import path from 'node:path';
import { cleanSettings, defaultSettings, isValidSetting } from '../shared/settings-schema.mjs';
import { sweepTemps, writeAtomic } from './files.mjs';

function readSettings(fs, file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { state: 'missing' };
    return { state: 'broken' };
  }
  try {
    const raw = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!raw || typeof raw !== 'object' || !raw.settings || typeof raw.settings !== 'object') return { state: 'broken' };
    return { state: 'ok', settings: cleanSettings(raw.settings) };
  } catch {
    return { state: 'broken' };
  }
}

export class SettingsStore {
  #fs;
  #paths;
  #value;
  #saved = null; // 硬盘上现在是什么

  constructor(paths, { fs = nodeFs } = {}) {
    this.#fs = fs;
    this.#paths = paths;
  }

  /**
   * @param importLegacy 只在完全没有设置文件时调用一次，返回要带过来的几项（或 null）
   * @returns {{ settings, from: 'file'|'backup'|'legacy'|'default' }}
   */
  load({ importLegacy } = {}) {
    sweepTemps(this.#paths.settings, { fs: this.#fs });
    sweepTemps(this.#paths.settingsBackup, { fs: this.#fs });
    const main = readSettings(this.#fs, this.#paths.settings);
    if (main.state === 'ok') return this.#settle(main.settings, 'file');

    const backup = readSettings(this.#fs, this.#paths.settingsBackup);
    if (backup.state === 'ok') return this.#settle(backup.settings, 'backup', true);

    // 两份都没有才算第一次启动；有文件但坏了，不能拿旧版的设置来盖。
    const first = main.state === 'missing' && backup.state === 'missing';
    const legacy = first ? importLegacy?.() ?? null : null;
    const settings = legacy ? cleanSettings({ ...defaultSettings(), ...legacy }) : defaultSettings();
    return this.#settle(settings, legacy ? 'legacy' : 'default', true);
  }

  /** 只看不写：给“只注入一次”用，不在硬盘上留东西。 */
  peek() {
    const main = readSettings(this.#fs, this.#paths.settings);
    return main.state === 'ok' ? main.settings : readSettings(this.#fs, this.#paths.settingsBackup).settings ?? defaultSettings();
  }

  #settle(settings, from, write = false) {
    this.#value = settings;
    if (write) this.#write(settings);
    else this.#saved = serialize(settings);
    return { settings: this.current, from };
  }

  get current() {
    return structuredClone(this.#value);
  }

  /** 改一项。值不对就拒绝，文件不动。 */
  set(key, value) {
    const reply = this.change(key, value);
    if (reply.ok) this.save();
    return reply;
  }

  /** 只改内存里的，马上能用；之后要叫一次 save()。落盘要等硬盘确认，忙的时候能慢到几秒。 */
  change(key, value) {
    if (!isValidSetting(key, value)) return { ok: false, reason: `设置项或取值不对：${key}` };
    this.#value = { ...this.#value, [key]: structuredClone(value) };
    return { ok: true, settings: this.current };
  }

  save() {
    const text = serialize(this.#value);
    if (text === this.#saved) return;
    // 先把上次那份好的存成备份，再换正式文件。
    if (this.#saved) writeAtomic(this.#paths.settingsBackup, this.#saved, { fs: this.#fs });
    this.#write(this.#value);
  }

  #write(settings) {
    this.#fs.mkdirSync(path.dirname(this.#paths.settings), { recursive: true, mode: 0o700 });
    writeAtomic(this.#paths.settings, serialize(settings), { fs: this.#fs });
    this.#saved = serialize(settings);
  }
}

function serialize(settings) {
  return `${JSON.stringify({ version: 1, settings }, null, 2)}\n`;
}
