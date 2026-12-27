import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import builder from 'electron-builder';
import { build as buildWeb } from 'vite';
import { inspectWindows } from './inspect-windows.mjs';

const { Platform, Arch, build } = builder;
// Moderate LZMA settings limit peak memory while packing pre-compressed artwork.
process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL ??= '5';
const require = createRequire(import.meta.url);
const { name, version, description, productName, devDependencies } = require('../package.json');
const qa = process.argv.includes('--qa');
const win = !process.argv.includes('--mac');
const mac = !process.argv.includes('--win');
if (!win && !mac) throw new Error('Use either --win or --mac. No flag builds both.');
if (mac && process.platform !== 'darwin') throw new Error('Mac packaging requires macOS. Use --win to build Windows alone.');
const output = resolve(qa ? 'release/.qa' : 'release');
await mkdir(output, { recursive: true });
const project = await mkdtemp(join(output, '.package-'));
const icon = join(project, 'build', 'icon.png');
const dist = join(project, 'dist');
const windowsSetup = productName + '-Windows-x64-' + version + '.exe';
const macArchive = productName + '-Mac-arm64-' + version + '.zip';
const appName = productName + '.app';
const notices = join(project, 'build', 'THIRD-PARTY-NOTICES.txt');

async function bundledLicenses() {
  const { packages } = JSON.parse(await readFile('package-lock.json', 'utf8'));
  const credits = [];
  for (const [path, dependency] of Object.entries(packages)) {
    if (!path || dependency.dev) continue;
    const files = (await readdir(path)).filter(file => /^(licen[cs]e|notice)(\..*)?$/i.test(file));
    if (!files.length) throw new Error('Missing license for ' + path);
    credits.push(path.replace(/^node_modules\//, '') + ' ' + dependency.version);
    for (const file of files) credits.push(await readFile(join(path, file), 'utf8'));
  }
  await writeFile(notices, credits.join('\n\n'));
}

// Isolated staging includes only the web build and Electron entrypoints.
// No project root, test fixtures, development dependencies or earlier dist.
async function stage() {
  if (qa) {
    await cp(resolve('dist'), dist, { recursive: true });
  } else {
    await buildWeb({ build: { outDir: dist } });
  }
  await mkdir(join(project, 'build'));
  await bundledLicenses();
  await writeFile(icon, new Resvg(await readFile('desktop/icon.svg')).render().asPng());
  await cp('desktop/main.cjs', join(project, 'main.cjs'));
  await cp('desktop/protocol.cjs', join(project, 'protocol.cjs'));
  await writeFile(join(project, 'package.json'), JSON.stringify({
    name, version, description, productName, main: 'main.cjs', author: productName, private: true,
  }));
}

async function packageFor(targets) {
  await build({
    projectDir: project,
    targets,
    publish: 'never',
    config: {
      appId: 'game.wugeng.zhenhunlu',
      productName,
      electronVersion: devDependencies.electron,
      npmRebuild: false,
      directories: { output },
      files: ['dist/**/*', 'main.cjs', 'protocol.cjs', 'package.json'],
      extraResources: [{ from: notices, to: 'THIRD-PARTY-NOTICES.txt' }],
      asar: true,
      publish: null,
      electronFuses: {
        runAsNode: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false,
        onlyLoadAppFromAsar: true,
        enableEmbeddedAsarIntegrityValidation: true,
      },
      mac: {
        icon,
        identity: '-',
        hardenedRuntime: false,
        notarize: false,
        category: 'public.app-category.action-games',
      },
      win: { icon, signExecutable: false, requestedExecutionLevel: 'asInvoker' },
      nsis: {
        artifactName: windowsSetup,
        unicode: true,
        oneClick: true,
        perMachine: false,
        packElevateHelper: false,
        allowElevation: false,
        differentialPackage: false,
        deleteAppDataOnUninstall: false,
        installerLanguages: ['zh_CN', 'en_US'],
        shortcutName: productName,
        createDesktopShortcut: true,
        createStartMenuShortcut: true,
      },
    },
  });
}

async function digest(filename) {
  const hash = createHash('sha256');
  for await (const piece of createReadStream(join(output, filename))) hash.update(piece);
  return hash.digest('hex') + '  ' + filename;
}

try {
  await stage();
  const files = [];
  if (mac) {
    await packageFor(Platform.MAC.createTarget('dir', Arch.arm64));
    const app = join(output, 'mac-arm64', appName);
    execFileSync('codesign', ['--verify', '--deep', '--strict', app]);
    execFileSync('ditto', ['-c', '-k', '--keepParent', app, join(output, macArchive)]);
    files.push(macArchive);
  }
  if (win) {
    await packageFor(Platform.WINDOWS.createTarget('nsis', Arch.x64));
    await inspectWindows(output, mac);
    files.push(windowsSetup);
  }
  const results = await Promise.all(files.map(digest));
  await writeFile(join(output, mac && win ? 'SHA256SUMS' : mac ? 'SHA256SUMS-mac' : 'SHA256SUMS-win'), results.join('\n') + '\n');
  console.log(output, results.join('\n'));
} finally {
  await rm(project, { recursive: true, force: true });
}
