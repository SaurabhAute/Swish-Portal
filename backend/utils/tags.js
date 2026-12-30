function tags(text) {
  const found = text.normalize('NFC').matchAll(/(?:^|[^\p{L}\p{M}\p{N}_#])#([\p{L}\p{N}_][\p{L}\p{N}\p{M}_]*)/gu);
  const unique = new Set();
  for (const [, tag] of found) {
    if ([...tag].length <= 40) unique.add(tag.toLowerCase());
    if (unique.size === 15) break;
  }
  return [...unique];
}
module.exports = tags;
