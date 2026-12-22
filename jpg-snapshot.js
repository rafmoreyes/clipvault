'use strict';

const fs = require('node:fs');
const path = require('node:path');

const IMAGE_ID = /^\d{4}-\d{2}-\d{2}\/[\w-]+\.png$/;
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const MAX_SOURCE_BYTES = 256 * 1024 * 1024;
const JPEG_QUALITY = 92;

// Uma conversão rápida e local, sem alterar o PNG do ClipVault.
// Diretório de destino configurado no processo principal (fora de ClipVaultData).
async function saveJpgSnapshot({ id, dataDirectory, snapshotsDirectory, nativeImage }) {
  if (typeof id !== 'string' || !IMAGE_ID.test(id)) throw new Error('Imagem inválida');
  if (!nativeImage || typeof nativeImage.createFromBuffer !== 'function') {
    throw new Error('Conversor JPEG indisponível');
  }

  const sourcePath = path.join(dataDirectory, ...id.split('/'));
  const stat = await fs.promises.lstat(sourcePath);
  if (!stat.isFile() || stat.size < 24 || stat.size > MAX_SOURCE_BYTES) {
    throw new Error('PNG original inválido ou muito grande');
  }

  const png = await fs.promises.readFile(sourcePath);
  if (!png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new Error('Arquivo original não é PNG');
  }

  const image = nativeImage.createFromBuffer(png);
  if (!image || image.isEmpty()) throw new Error('Não foi possível abrir o PNG');
  const jpg = image.toJPEG(JPEG_QUALITY);
  if (!Buffer.isBuffer(jpg) || jpg.length < 4 ||
      jpg[0] !== 0xff || jpg[1] !== 0xd8 ||
      jpg[jpg.length - 2] !== 0xff || jpg[jpg.length - 1] !== 0xd9) {
    throw new Error('Falha na conversão para JPG');
  }

  await fs.promises.mkdir(snapshotsDirectory, { recursive: true });
  const original = path.basename(id, '.png');
  for (let n = 1; n <= 9999; n++) {
    const suffix = n === 1 ? '' : '__' + String(n).padStart(2, '0');
    const filename = original + suffix + '.jpg';
    const destination = path.join(snapshotsDirectory, filename);
    try {
      // 'wx' garante que um novo snapshot nunca substitua um anterior.
      await fs.promises.writeFile(destination, jpg, { flag: 'wx' });
      return { filename, path: destination };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  throw new Error('Não foi possível gerar um nome de JPG exclusivo');
}

module.exports = { saveJpgSnapshot, IMAGE_ID, JPEG_QUALITY };
