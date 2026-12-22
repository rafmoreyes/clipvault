'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { saveJpgSnapshot, JPEG_QUALITY } = require('../jpg-snapshot');

const PNG_SIG = Buffer.from('89504e470d0a1a0a', 'hex');
const JPEG_DATA = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

async function run() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clipvault-jpg-'));
  const original = '2026-11-13/13_11_2026_15h30m_01.png';
  const source = path.join(tmp, 'ClipVaultData', ...original.split('/'));
  const output = path.join(tmp, 'clipvault', 'snapshots');
  const png = Buffer.concat([PNG_SIG, Buffer.alloc(24)]);
  const invoked = [];
  const nativeImage = {
    createFromBuffer: bytes => {
      assert.deepEqual(bytes, png);
      return {
        isEmpty: () => false,
        toJPEG: quality => {
          invoked.push(quality);
          return Buffer.from(JPEG_DATA);
        }
      };
    }
  };
  try {
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, png);

    const first = await saveJpgSnapshot({
      id: original, dataDirectory: path.join(tmp, 'ClipVaultData'),
      snapshotsDirectory: output, nativeImage
    });
    assert.equal(first.filename, '13_11_2026_15h30m_01.jpg');
    assert.deepEqual(fs.readFileSync(first.path), JPEG_DATA);
    assert.deepEqual(fs.readFileSync(source), png, 'PNG original deve ficar intacto');
    assert.deepEqual(invoked, [JPEG_QUALITY]);

    // Repetir J gera NOVO arquivo, não sobrescreve JPG anterior.
    const second = await saveJpgSnapshot({
      id: original, dataDirectory: path.join(tmp, 'ClipVaultData'),
      snapshotsDirectory: output, nativeImage
    });
    assert.equal(second.filename, '13_11_2026_15h30m_01__02.jpg');
    assert.deepEqual(fs.readFileSync(first.path), JPEG_DATA);
    assert.deepEqual(fs.readFileSync(second.path), JPEG_DATA);

    const before = fs.readdirSync(output).sort();
    for (const invalidId of [
      '../../other.png', '2026-11-13/../../other.png',
      '2026-11-13/file.jpg', 'random.png', null
    ]) {
      await assert.rejects(saveJpgSnapshot({
        id: invalidId, dataDirectory: tmp, snapshotsDirectory: output, nativeImage
      }), /Imagem inválida/);
    }
    assert.deepEqual(fs.readdirSync(output).sort(), before);

    const badSource = '2026-11-13/bad.png';
    fs.writeFileSync(path.join(path.dirname(source), 'bad.png'), Buffer.alloc(40, 5));
    await assert.rejects(saveJpgSnapshot({
      id: badSource, dataDirectory: path.join(tmp, 'ClipVaultData'),
      snapshotsDirectory: output, nativeImage
    }), /não é PNG/);

    const emptyImage = { createFromBuffer: () => ({ isEmpty: () => true }) };
    await assert.rejects(saveJpgSnapshot({
      id: original, dataDirectory: path.join(tmp, 'ClipVaultData'),
      snapshotsDirectory: output, nativeImage: emptyImage
    }), /Não foi possível abrir o PNG/);
    assert.deepEqual(fs.readdirSync(output).sort(), before);

    console.log('ClipVault JPG: conversão local, qualidade, nome único, PNG preservado e IDs seguros OK.');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
