// 换 Orca 的颜色会动到用户自己选的主题，所以这里把“记住”和“还原”查细一点。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Look, pluginFiles, readTheme, remember, takeOff, undo } from '../../src/daemon/look.mjs';

const KEY = 'local.x';
const mine = (base) => `plugin:${KEY}/runtime-${base}`;
const room = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-look-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const theme = (name) => ({ dark: { app: `${name}-app-dark`, terminal: `${name}-term-dark`, key: `${name}-d` }, light: { app: `${name}-app-light`, terminal: `${name}-term-light`, key: `${name}-l` } });

/** 假的 Orca：apply 改哪些设置照着 1.4.322 的源码来（plugin-appearance-colors.ts）。 */
function fakeOrca(start = {}) {
  const orca = {
    os: 'dark', calls: [], broken: false,
    settings: { theme: 'system', pluginAppThemeDark: 'plugin:acme.dusk/dusk', pluginAppThemeLight: null, editorThemeDark: null, editorThemeLight: 'plugin:acme.dusk/dawn', terminalThemeDark: 'Ghostty Default Style Dark', terminalThemeLight: 'Builtin Tango Light', terminalUseSeparateLightTheme: false, terminalColorOverrides: { background: '#101010' }, terminalPluginPalettes: [{ id: 'plugin:acme.dusk/dusk' }], ...start },
    page: {
      read: async () => ({ scheme: orca.settings.theme === 'system' ? orca.os : orca.settings.theme, settings: structuredClone(orca.settings) }),
      put: async (patch) => { orca.calls.push(['put', Object.keys(patch).sort().join()]); Object.assign(orca.settings, patch); return true; },
      wear: async (plugin, { app }) => {
        orca.calls.push(['wear', app]);
        if (orca.broken) return { ok: false, reason: '插件被停用了' };
        const base = app.endsWith('dark') ? 'dark' : 'light'; const slot = base === 'dark' ? 'Dark' : 'Light'; const id = `plugin:${plugin}/runtime-${base}`;
        Object.assign(orca.settings, { theme: base, [`pluginAppTheme${slot}`]: id, [`editorTheme${slot}`]: id, [`terminalTheme${slot}`]: id, terminalUseSeparateLightTheme: true });
        delete orca.settings[base === 'dark' ? 'terminalColorOverrides' : 'terminalColorOverridesLight'];
        orca.settings.terminalPluginPalettes = [...(orca.settings.terminalPluginPalettes ?? []).filter((item) => item.id !== id), { id }];
        return { ok: true };
      },
      remove: async () => ({ ok: true }),
    },
  };
  return orca;
}
const fresh = (t, orca) => { const dir = room(t); const file = path.join(dir, 'look.json'); const look = new Look({ file }); look.setPlugin(KEY); return { look, file, dir, before: structuredClone(orca.settings) }; };

test('换上再换回：用户原来的每一项都一模一样，“跟随系统”一直没丢', async (t) => {
  const orca = fakeOrca();
  const { look, file, before } = fresh(t, orca);
  assert.deepEqual(await look.wear(theme('a'), orca.page), { changed: true });
  assert.equal(orca.settings.pluginAppThemeDark, mine('dark'));
  assert.equal(orca.settings.theme, 'system');
  assert.equal(orca.settings.terminalUseSeparateLightTheme, false);
  assert.equal(orca.settings.pluginAppThemeLight, null, '只换现在这种深浅');
  // 同一套再来不重复换；换另一套、切到浅色再换，原来的还记得住
  assert.deepEqual(await look.wear(theme('a'), orca.page), { changed: false });
  await look.wear(theme('b'), orca.page);
  orca.os = 'light';
  await look.wear(theme('b'), orca.page);
  assert.deepEqual([orca.settings.pluginAppThemeLight, orca.settings.theme], [mine('light'), 'system']);
  // 后台重启，只剩文件
  const again = new Look({ file });
  assert.deepEqual(await again.wear(null, orca.page), { changed: true });
  assert.deepEqual(orca.settings, before);
  assert.equal(again.wearing, false);
  assert.deepEqual(await again.wear(null, orca.page), { changed: false });
});

test('用户中途自己换了主题：不抢回来，还原时也不动他新选的', async (t) => {
  const orca = fakeOrca();
  const { look, before } = fresh(t, orca);
  await look.wear(theme('a'), orca.page);
  orca.settings.pluginAppThemeDark = 'plugin:acme.new/new';
  orca.settings.theme = 'dark';
  assert.deepEqual(await look.wear(theme('a'), orca.page), { changed: false });
  assert.equal(orca.settings.pluginAppThemeDark, 'plugin:acme.new/new');
  await look.wear(null, orca.page);
  assert.deepEqual(orca.settings, { ...before, pluginAppThemeDark: 'plugin:acme.new/new', theme: 'dark' });
  // 他换了以后又换皮肤：先补记他新选的，再换；还原回到新选的
  await look.wear(theme('b'), orca.page);
  assert.equal(orca.settings.pluginAppThemeDark, mine('dark'));
  await look.wear(null, orca.page);
  assert.equal(orca.settings.pluginAppThemeDark, 'plugin:acme.new/new');
  assert.deepEqual(orca.settings.terminalColorOverrides, { background: '#101010' });
});

test('先记稳再动手：记不下来就不换；换到一半断了，下次先收拾好', async (t) => {
  const orca = fakeOrca();
  const { look, file, before } = fresh(t, orca);
  // 刚换完、还没来得及改回“跟随系统”就断了
  const { put } = orca.page;
  orca.page.put = async () => { throw new Error('断了'); };
  await assert.rejects(look.wear(theme('a'), orca.page), /断了/);
  assert.equal(orca.settings.theme, 'dark');
  orca.page.put = put;
  const next = new Look({ file });
  assert.deepEqual(await next.wear(theme('a'), orca.page), { changed: true });
  assert.equal(orca.settings.theme, 'system');
  await next.wear(null, orca.page);
  assert.deepEqual(orca.settings, before);
  // 断在一半以后直接要还原，也还得干净
  orca.page.put = async () => { throw new Error('断了'); };
  await assert.rejects(next.wear(theme('a'), orca.page));
  orca.page.put = put;
  await new Look({ file }).restore(orca.page);
  assert.deepEqual(orca.settings, before);
  // 文件写不进去：一步都不动
  const calls = orca.calls.length;
  const blocked = new Look({ file });
  fs.rmSync(file, { force: true });
  fs.mkdirSync(file);
  await assert.rejects(blocked.wear(theme('b'), orca.page));
  assert.equal(orca.calls.length, calls);
});

test('刚换上那一刻用户正好自己改了深浅：听他的', async (t) => {
  const orca = fakeOrca();
  const { look } = fresh(t, orca);
  const { wear } = orca.page;
  orca.page.wear = async (...args) => { const reply = await wear(...args); orca.settings.theme = 'light'; return reply; };
  await look.wear(theme('a'), orca.page);
  assert.equal(orca.settings.theme, 'light');
});

test('插件不听话：什么都没变，下次还会再试；同时来两次也不会把自己的颜色当成用户的', async (t) => {
  const orca = fakeOrca();
  const { look, before } = fresh(t, orca);
  orca.broken = true;
  assert.deepEqual(await look.wear(theme('a'), orca.page), { changed: false, reason: '插件被停用了' });
  assert.deepEqual(orca.settings, before);
  orca.broken = false;
  await Promise.all([look.wear(theme('a'), orca.page), look.wear(theme('b'), orca.page), look.wear(null, orca.page)]);
  assert.deepEqual(orca.settings, before);
  await look.wear(theme('a'), orca.page);
  orca.page.remove = async () => ({ ok: false, code: 'other', reason: '拆不掉' });
  assert.match((await takeOff(look, orca.page, { plugin: '/nonexistent/x' })).reason, /拆不掉/);
  assert.equal(look.plugin, KEY, '没拆掉就还记着');
  orca.page.remove = async () => ({ ok: false, code: 'plugin_not_found' });
  assert.equal((await takeOff(look, orca.page, { plugin: '/nonexistent/x' })).ok, true, '本来就没了也算拆掉');
  assert.deepEqual([orca.settings, look.plugin], [before, null]);
});

test('没装插件就一步不动；没配这种深浅的主题，就用回用户自己的', async (t) => {
  const orca = fakeOrca();
  const bare = new Look({ file: path.join(room(t), 'x.json') });
  assert.equal((await bare.wear(theme('a'), orca.page)).changed, false);
  assert.equal(orca.calls.length, 0);
  const { look, before } = fresh(t, orca);
  await look.wear(theme('a'), orca.page);
  await look.wear({ light: theme('b').light }, orca.page);
  assert.deepEqual(orca.settings, before);
  assert.deepEqual(undo(null, orca.settings, KEY), {});
  assert.deepEqual(remember(null, {}, KEY).terminalThemeDark, null);
});

test('皮肤的主题文件：要成对、深浅对得上，写坏了只说原因', (t) => {
  const dir = room(t);
  const put = (name, value) => { fs.mkdirSync(path.join(dir, 'orca'), { recursive: true }); fs.writeFileSync(path.join(dir, 'orca', name), typeof value === 'string' ? value : JSON.stringify(value)); };
  assert.equal(readTheme(dir), null);
  put('app-dark.json', { base: 'dark', tokens: {} });
  const notes = [];
  assert.equal(readTheme(dir, notes), null);
  assert.match(notes[0], /少了 terminal-dark\.json/);
  put('terminal-dark.json', { mode: 'dark', terminal: {} });
  put('app-light.json', { base: 'dark' });
  put('terminal-light.json', '{');
  const later = [];
  assert.deepEqual(Object.keys(readTheme(dir, later)), ['dark']);
  assert.equal(later.length, 1);
  const files = pluginFiles();
  const manifest = JSON.parse(files['orca-plugin.json']);
  assert.deepEqual(manifest.capabilities, [{ kind: 'appearance:write' }], '只要改颜色这一样权限');
});
