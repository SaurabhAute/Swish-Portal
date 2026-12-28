const sharp = require('sharp');
const cloudinary = require('../config/cloudinary');

// Decode the complete input under a pixel ceiling. Re-encode without metadata or trailing bytes.
async function normalize(buffer, mime, avatar = false) {
  const image = sharp(buffer, { failOn: 'warning', limitInputPixels: 20000000 });
  const { format, pages } = await image.metadata();
  if (!['png','jpeg','webp', ...(avatar ? ['gif'] : [])].includes(format) ||
      mime !== 'image/' + format || (pages || 1) > 1) throw new Error('Invalid image');
  const edge = avatar ? 512 : 2400;
  return image.rotate().resize(edge, edge, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
}

function store(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder: 'swish/posts', type: 'authenticated', resource_type: 'image', allowed_formats: ['webp'],
    }, (err, data) => err ? reject(err) : resolve(data.public_id));
    stream.on('error', reject);
    stream.end(buffer);
  });
}

async function download(publicId) {
  const url = cloudinary.url(publicId, {
    type: 'authenticated', resource_type: 'image', secure: true, sign_url: true, format: 'webp',
  });
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok || response.headers.get('content-type') !== 'image/webp') throw new Error('Unavailable image');
  return Buffer.from(await response.arrayBuffer());
}

module.exports = { normalize, store, download };
