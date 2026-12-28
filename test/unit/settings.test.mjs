import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { SettingsStore } from '../../src/daemon/settings.mjs';
import { suitePaths } from '../../src/daemon/paths.mjs';
import { convertLegacy, installDirFromStartup, readLegacySettings } from '../../src/daemon/legacy.mjs';
import { SETTINGS, cleanSettings, defaultSettings } from '../../src/shared/settings-schema.mjs';

function room(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, paths: suitePaths({ env: { XDG_CONFIG_HOME: dir }, platform: 'linux', home: dir }) };
}

test('设置不超过 7 项，坏值换成默认值，多余的键丢掉', () => {
  assert.ok(Object.keys(SETTINGS).filter((key) => key !== 'sky').length <= 7, '皮肤和天色算一项');
  assert.deepEqual(cleanSettings({ motion: '疯狂', sky: 'dusk', secret: 1 }), { ...defaultSettings(), sky: 'dusk' });
  assert.deepEqual(cleanSettings(null), defaultSettings());
});

test('第一次启动写出默认设置，改一项能读回来，错的取值被拒绝', (t) => {
  const { paths } = room(t);
  const store = new SettingsStore(paths);
  assert.equal(store.load().from, 'default');
  assert.equal(store.set('motion', 'calm').ok, true);
  assert.equal(store.set('motion', '乱写').ok, false);
  assert.equal(store.set('__proto__', {}).ok, false);
  const again = new SettingsStore(paths).load();
  assert.equal(again.from, 'file');
  assert.equal(again.settings.motion, 'calm');
});

// 在写设置的每一步都断一次电：之后重新启动，读到的必须是完整的旧设置或完整的新设置。
test('写到任何一步断电，设置都不丢', (t) => {
  const steps = ['openSync', 'writeSync', 'fsyncSync', 'closeSync', 'renameSync'];
  let cuts = 0;
  for (const partial of [false, true]) {
    for (const step of steps) {
      for (let nth = 1; nth <= 8; nth += 1) {
        const { paths } = room(t);
        new SettingsStore(paths).load();
        assert.equal(new SettingsStore(paths).load().settings.sky, 'orca');
        let seen = 0;
        let dead = false;
        const fake = new Proxy(fs, {
          get(target, name) {
            const real = target[name];
            if (typeof real !== 'function') return real;
            return (...args) => {
              if (dead) throw Object.assign(new Error('断电'), { code: 'EPOWER' });
              if (name === step && (seen += 1) === nth) {
                dead = true;
                if (partial && name === 'writeSync') real(args[0], String(args[1]).slice(0, 9)); // 只写进去半截
                throw Object.assign(new Error('断电'), { code: 'EPOWER' });
              }
              return real(...args);
            };
          },
        });
        const store = new SettingsStore(paths, { fs: fake });
        store.load();
        if (dead) { cuts += 1; continue; }
        try { store.set('sky', 'dusk'); } catch (error) { assert.equal(error.code, 'EPOWER'); cuts += 1; }
        const after = new SettingsStore(paths).load();
        assert.ok(['orca', 'dusk'].includes(after.settings.sky), `${step} 第 ${nth} 次`);
        assert.deepEqual({ ...after.settings, sky: 0 }, { ...defaultSettings(), sky: 0 });
        assert.deepEqual(fs.readdirSync(paths.dir).filter((name) => name.includes('.tmp-')), [], '半截的临时文件要清掉');
      }
    }
  }
  assert.ok(cuts > 20, `只断了 ${cuts} 次`);
});

test('正式文件被写花了就用备份，两份都坏了回到默认值，都不去翻旧版', (t) => {
  const { paths } = room(t);
  const store = new SettingsStore(paths);
  store.load();
  store.set('language', 'en');
  store.set('language', 'zh');
  const importLegacy = () => assert.fail('不该再导入旧版');
  for (const junk of ['', '{"version":1,"sett', '\0'.repeat(200), '[]']) {
    fs.writeFileSync(paths.settings, junk);
    const { settings, from } = new SettingsStore(paths).load({ importLegacy });
    assert.equal(from, 'backup');
    assert.equal(settings.language, 'en');
  }
  fs.writeFileSync(paths.settings, '坏');
  fs.writeFileSync(paths.settingsBackup, '坏');
  assert.deepEqual(new SettingsStore(paths).load({ importLegacy }), { settings: defaultSettings(), from: 'default' });
});

test('旧版三项的对应关系，缺了用默认值', () => {
  assert.deepEqual(convertLegacy({ motionLevel: 'ultra', enabled: false, language: 'en', ccProProxyUrl: 'http://x' }), { language: 'en', motion: 'lively', enabled: false });
  assert.equal(convertLegacy({ motionLevel: 'standard' }).motion, 'lively');
  assert.equal(convertLegacy({ motionLevel: 'subtle' }).motion, 'calm');
  assert.equal(convertLegacy({ motionLevel: 'off' }).motion, 'still');
  assert.deepEqual(convertLegacy({ language: 'fr', enabled: 'yes' }), { language: 'auto', motion: 'lively', enabled: true });
});

test('从开机脚本里找到旧版装在哪，中文路径和空格都行', () => {
  const script = 'Set WshShell = CreateObject("WScript.Shell")\r\nWshShell.Run """C:\\Program Files\\nodejs\\node.exe"" ""D:\\某 目录\\orca-obsidian-prism\\src\\daemon.mjs""", 0, False\r\n';
  assert.equal(installDirFromStartup(Buffer.from(`\uFEFF${script}`, 'utf16le')), 'D:\\某 目录\\orca-obsidian-prism');
  assert.equal(installDirFromStartup(Buffer.from('随便什么')), null);
});

test('第一次启动从旧版带三项过来，旧文件和它的目录一点没变', (t) => {
  const { dir, paths } = room(t);
  const old = path.join(dir, '旧版');
  fs.mkdirSync(old);
  const file = path.join(old, 'user-config.state.json');
  fs.writeFileSync(file, '\uFEFF{"language":"en","motionLevel":"off","enabled":false,"material":"glass"}');
  fs.utimesSync(file, 1000, 1000);
  fs.chmodSync(file, 0o444);
  fs.chmodSync(old, 0o555);
  const mark = () => [fs.readdirSync(old), createHash('sha256').update(fs.readFileSync(file)).digest('hex'), fs.statSync(file).mtimeMs, fs.statSync(old).mtimeMs, fs.statSync(file).ino];
  const before = mark();
  const { settings, from } = new SettingsStore(paths).load({ importLegacy: () => readLegacySettings({ from: old }) });
  const after = mark();
  fs.chmodSync(old, 0o755); // 放开权限，测试目录才删得掉
  assert.equal(from, 'legacy');
  assert.deepEqual(settings, { ...defaultSettings(), language: 'en', motion: 'still', enabled: false });
  assert.deepEqual(after, before);
  // 第二次启动已经有自己的文件了，旧版怎么改都不再影响。
  assert.equal(new SettingsStore(paths).load({ importLegacy: () => assert.fail('只导入一次') }).from, 'file');
});

test('找不到旧版就跳过，不报错', (t) => {
  const { dir, paths } = room(t);
  assert.equal(readLegacySettings({ from: path.join(dir, '没有') }), null);
  assert.equal(readLegacySettings({ platform: 'win32', env: { APPDATA: 'C:\\没有' }, home: 'C:\\没有' }), null);
  assert.equal(new SettingsStore(paths).load({ importLegacy: () => readLegacySettings({ from: dir }) }).from, 'default');
});
