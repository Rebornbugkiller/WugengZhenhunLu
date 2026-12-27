import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { extractFile, getRawHeader, listPackage, statFile } from '@electron/asar';
import { NtExecutable, NtExecutableResource, Resource } from 'resedit';

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

// Inspect the *game* machine type. The NSIS launcher itself uses a 32-bit stub.
export async function inspectWindows(output, compareMac) {
  const dir = join(output, 'win-unpacked');
  const asar = join(dir, 'resources', 'app.asar');
  const { productName, version } = JSON.parse(extractFile(asar, 'package.json').toString());
  const pe = NtExecutable.from(await readFile(join(dir, productName + '.exe')));
  assert.equal(pe.newHeader.fileHeader.machine, 0x8664);
  const { entries } = NtExecutableResource.from(pe);
  const info = Resource.VersionInfo.fromEntries(entries)[0];
  const meta = info.getStringValues(info.getAllLanguagesForStringValues()[0]);
  assert.equal(meta.FileVersion, version);
  assert.equal(meta.ProductName, productName);
  assert.ok(Resource.IconGroupEntry.fromEntries(entries)[0].icons.length >= 1);
  const integrity = entries.find(entry => entry.type === 'INTEGRITY' && entry.id === 'ELECTRONASAR');
  const records = JSON.parse(Buffer.from(integrity.bin).toString());
  assert.equal(records.find(entry => entry.file === 'resources\\app.asar')?.value, sha256(getRawHeader(asar).headerString));
  const mac = join(output, 'mac-arm64', productName + '.app', 'Contents', 'Resources', 'app.asar');
  const files = listPackage(asar).map(file => file.slice(1));
  assert.ok(files.includes(join('dist', 'index.html')));
  if (compareMac) assert.deepEqual(files.toSorted(), listPackage(mac).map(file => file.slice(1)).toSorted());
  let count = 0;
  for (const file of files) {
    const entry = statFile(asar, file);
    if (entry.files) continue;
    assert.equal(entry.integrity.hash, sha256(extractFile(asar, file)), file);
    if (compareMac) assert.equal(entry.integrity.hash, statFile(mac, file).integrity.hash, file);
    count++;
  }
  console.log('Verified Windows x64 executable metadata, icon, ASAR integrity and', count, 'files.',
    compareMac ? 'Mac and Windows resources match.' : '');
}
