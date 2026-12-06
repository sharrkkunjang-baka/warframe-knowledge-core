'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const directory = 'D:/Warframe/warframe-content/images/validated-mod-card-images';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function storedModCard(signature) {
  const folder = path.join(directory, signature);
  try {
    const record = JSON.parse(fs.readFileSync(path.join(folder, 'verified.json'), 'utf8'));
    const imagePath = path.join(folder, 'card.png');
    const bytes = fs.readFileSync(imagePath);
    if (record.signature === signature && record.validation === 'passed' && record.sha256 === digest(bytes)) return imagePath;
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code) && !(error instanceof SyntaxError)) throw error;
  }
  return null;
}

function saveModCard(signature, imagePath, identity) {
  const bytes = fs.readFileSync(imagePath);
  if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('Validated Mod card must be PNG');
  const folder = path.join(directory, signature);
  fs.mkdirSync(folder, { recursive: true });
  const suffix = '.' + crypto.randomUUID() + '.tmp';
  const output = path.join(folder, 'card.png');
  const receipt = path.join(folder, 'verified.json');
  const imageTemporary = output + suffix;
  const receiptTemporary = receipt + suffix;
  try {
    fs.writeFileSync(imageTemporary, bytes);
    fs.writeFileSync(receiptTemporary, JSON.stringify({ version: 1, signature, identity, validation: 'passed', sha256: digest(bytes) }));
    fs.renameSync(imageTemporary, output);
    fs.renameSync(receiptTemporary, receipt);
  } finally {
    fs.rmSync(imageTemporary, { force: true });
    fs.rmSync(receiptTemporary, { force: true });
  }
  return output;
}

module.exports = { digest, storedModCard, saveModCard };
