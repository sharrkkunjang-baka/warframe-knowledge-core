'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { queryMaintainedModEffect } = require('./mod-effect-query');
const { resolveModContent } = require('./mod-content');
const { modDescriptionLines } = require('./mod-description');
const { resolveModCardFaceLabel } = require('./mod-card-face-label');
let officialCache;
function officialMod(uniqueName) {
  const file = path.join(root, 'knowledge/categories/official.json');
  const stamp = fs.statSync(file).mtimeMs;
  if (officialCache?.stamp !== stamp) officialCache = { stamp, rows: new Map(JSON.parse(fs.readFileSync(file, 'utf8')).mods.map(mod => [mod.uniqueName, mod])) };
  return officialCache.rows.get(uniqueName);
}
const pending = new Map();
const manifestCache = new Map();
const root = path.resolve(__dirname, '..');
const images = 'D:/Warframe/warframe-content/images';
const renderer = 'D:/qq-bot/temp/auto-localize-mod-card.py';

function manifest(file) {
  const stat = fs.statSync(file), key = `${stat.size}:${stat.mtimeMs}`;
  const cached = manifestCache.get(file);
  if (cached?.key === key) return cached.entries;
  const entries = new Map(JSON.parse(fs.readFileSync(file, 'utf8')).items.map(item => [item.uniqueName, item]));
  manifestCache.set(file, { key, entries });
  return entries;
}

function runPython(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('D:/Python312/python.exe', args, {
      windowsHide: true, cwd: 'D:/qq-bot', env: { ...process.env, PYTHONUTF8: '1' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    const record = chunk => { output = (output + chunk.toString()).slice(-4000); };
    child.stdout.on('data', record); child.stderr.on('data', record);
    const timer = setTimeout(() => { child.kill(); reject(new Error('Mod card generation timed out')); }, 45000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(output || 'Mod card generation failed')); });
  });
}

async function ensureCurrentModCard(payload) {
  if (payload?.kind !== 'mod' || !payload.fullCard) return payload;
  const name = payload.identity?.canonical || payload.identity?.displayName;
  if (!name) return payload;
  const identity = payload.identity?.uniqueName || payload.assetIdentity?.uniqueName;
  const match = queryMaintainedModEffect(`${name}的效果是什么`, { root, uniqueName: identity });
  if (!match) throw Object.assign(new Error('No maintained Mod content document'), {code:'WF_MOD_CONTENT_MISSING'});
  const [relative, id] = match.source.split('#');
  const raw = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
  const entry = (Array.isArray(raw) ? raw : [raw]).find(item => item.id === id);
  const uniqueName = entry.officialUniqueName || entry.subject.officialUniqueName;
  const mod = officialMod(uniqueName);
  // All Mod faces use installation compatibility, including named weapon augments.
  // Never substitute effect categories or broad weapon types for a specific weapon.
  const cardFaceLabel = mod ? resolveModCardFaceLabel(mod) : null;
  const faceCopy = [...(entry?.effectDetails || []), ...(entry?.setBonusDetails || [])];
  // 所有 Mod 卡面统一最多两行；不再由占位符或同伴分类决定是否重绘。
  const originalDirectory = path.join(images, 'wiki-mod-card-images');
  const original = manifest(path.join(originalDirectory, 'manifest.json')).get(uniqueName);
  const reviewed = manifest(path.join(images, 'reviewed-mod-card-images/manifest.json')).get(uniqueName)
    || manifest(path.join(images, 'mod-card-images/manifest.json')).get(uniqueName);
  const hydrated = { ...resolveModContent(match.source, root), ...(cardFaceLabel ? { cardFaceLabel } : {}) };
  if (!original || !reviewed?.sourceSha256) {
    // 没有官方原图/审核记录的 Mod 不报错：照常出卡，图片位写「还没有官方图」（用户 2026-12 裁决）。
    return {
      ...payload,
      imageReviewMessage: '还没有官方图',
      modInfo: { ...payload.modInfo, descriptionLines: modDescriptionLines(hydrated) }
    };
  }
  const source = path.join(originalDirectory, original.imageName);
  const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  if (sourceHash !== reviewed.sourceSha256) throw new Error('Reviewed Mod card source hash differs');
  // Reviewed faces are pinned to their localized copy and original source image.
  const faceCopyHash = crypto.createHash('sha256').update(JSON.stringify([
    hydrated.subject?.displayName, hydrated.effectDetails || [], hydrated.setBonusDetails || []
  ])).digest('hex');
  if (reviewed.reviewStatus === 'approved' && reviewed.reviewedFaceCopySha256 === faceCopyHash && reviewed.imageName) {
    const directory = path.join(images, 'mod-card-images');
    const imagePath = path.join(directory, path.basename(reviewed.imageName));
    const storedImage = fs.existsSync(imagePath) && fs.readFileSync(imagePath);
    if (storedImage && crypto.createHash('sha256').update(storedImage).digest('hex') === reviewed.sha256) {
      return { ...payload, imagePath, modInfo: { ...payload.modInfo, descriptionLines: modDescriptionLines(hydrated) } };
    }
  }
  // The face and the surrounding description must use this same fresh snapshot.
  const { digest, storedModCard, saveModCard } = require('./mod-card-store');
  const artworkSources = JSON.parse(fs.readFileSync(path.join(root, 'knowledge/assets/mod-artwork-sources.json'), 'utf8'));
  const storedSignature = digest(JSON.stringify({
    version: 1, hydrated, sourceHash, cardFaceLabel,
    artwork: artworkSources.items[uniqueName] || null,
    renderers: [__filename, path.join(root, 'src/mod-card-independent.js'),
      path.join(root, 'scripts/render-independent-mod-card.py'), renderer].map(file => digest(fs.readFileSync(file)))
  }));
  const stored = storedModCard(storedSignature);
  if (stored) return { ...payload, imagePath: stored, modInfo: { ...payload.modInfo, descriptionLines: modDescriptionLines(hydrated) } };
  const independent = await require('./mod-card-independent').ensureIndependentModCard(payload, { hydrated, source, sourceHash, cardFaceLabel });
  if (independent) return { ...independent, imagePath: saveModCard(storedSignature, independent.imagePath, { uniqueName, sourceHash }) };
  const signature = crypto.createHash('sha256').update(JSON.stringify({
    title: hydrated.subject.displayName, effects: hydrated.effectDetails,
    setBonus: hydrated.setBonusDetails || [], cardFaceLabel, sourceHash,
    renderer: fs.statSync(renderer).mtimeMs
  })).digest('hex');
  const work = path.join('D:/Temp/mod-effect-cards', signature);
  const stem = path.parse(source).name, output = path.join(work, stem + '-cn.png');
  const approved = path.join(work, 'verified.json');
  if (!fs.existsSync(approved) || !fs.existsSync(output)) {
    if (!pending.has(signature)) pending.set(signature, (async () => {
      fs.mkdirSync(work, { recursive: true });
      const snapshot = path.join(work, 'resolved-source.json');
      fs.writeFileSync(snapshot, JSON.stringify([hydrated], null, 2) + '\n');
      await runPython([renderer, '--source', source, '--knowledge', snapshot, '--out', work]);
      const report = JSON.parse(fs.readFileSync(path.join(work, stem + '-report.json'), 'utf8'));
      const { verifyDerivedCard } = require('D:/qq-bot/scripts/warframe-mod-card-derivation');
      const verification = await verifyDerivedCard({ sourcePath: source, localizedPath: output, sourceSha256: sourceHash, allowedRegions: report.allowedRegions,
        // Reuse only the existing reviewed allowance for this exact source/identity.
        ...(reviewed.allowedRatioReview?.uniqueName === uniqueName && reviewed.sourceSha256 === sourceHash
          ? { maxAllowedRatio: reviewed.maxAllowedRatio } : {}),
        // User explicitly authorizes expanding the artwork inside the card.
        // The reported artwork rectangle joins the text regions; frame and
        // header pixels remain protected by the zero-outside-change check.
        ...(report.adaptiveArtwork?.expanded ? { maxAllowedRatio: 0.8 } : {}) });
      if (!verification.valid || report.outsideChangedPixels !== 0) throw new Error('Mod card derivation rejected: ' + verification.reason);
      fs.writeFileSync(approved, JSON.stringify({ signature, sourceHash, effects: report.effects }));
    })().finally(() => pending.delete(signature)));
    await pending.get(signature);
  }
  return {
    ...payload,
    imagePath: saveModCard(storedSignature, output, { uniqueName, sourceHash }),
    modInfo: { ...payload.modInfo, descriptionLines: modDescriptionLines(hydrated) }
  };
}

module.exports = { ensureCurrentModCard };
