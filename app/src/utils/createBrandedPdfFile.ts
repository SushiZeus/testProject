const encoder = new TextEncoder();

function escapePdfText(text: string) {
  return text
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/([\\()])/g, '\\$1');
}

function getJpegDimensions(bytes: Uint8Array) {
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return {
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
      };
    }
    offset += 2 + length;
  }
  return { width: 1024, height: 270 };
}

function makePageContent(lines: string[], pageNumber: number, logoWidth: number, logoHeight: number) {
  const commands = [
    `q 230 0 0 ${Math.round(230 * logoHeight / logoWidth)} 50 710 cm /Logo Do Q`,
    '0.95 0.47 0.13 RG 2 w 50 700 m 562 700 l S',
  ];
  let y = 680;
  lines.forEach((line) => {
    if (!line) { y -= 8; return; }
    const isTitle = line === 'CARGO VERIFICATION FORM' || line === 'DELIVERY NOTE';
    const isQuestion = /^\d+\./.test(line);
    const fontSize = isTitle ? 16 : isQuestion ? 11 : 10;
    const leading = isTitle ? 22 : isQuestion ? 18 : 14;
    if (isQuestion) y -= 6;
    const maxChars = isTitle ? 58 : isQuestion ? 86 : 96;
    const wrapped: string[] = [];
    for (let start = 0; start < line.length; start += maxChars) wrapped.push(line.slice(start, start + maxChars));
    wrapped.forEach((part, index) => {
      const color = isTitle || isQuestion ? '0.17 0.19 0.56' : '0.16 0.18 0.22';
      const font = isTitle || isQuestion ? 'F2' : 'F1';
      commands.push(`BT /${font} ${fontSize} Tf ${color} rg 50 ${y} Td (${escapePdfText(part)}) Tj ET`);
      y -= index === wrapped.length - 1 ? leading : 12;
    });
  });
  commands.push(`BT /F1 8 Tf 0.42 0.45 0.50 rg 525 26 Td (${pageNumber}) Tj ET`);
  const content = commands.join('\n');
  return { content, nextY: y };
}

/** Creates a branded, printable PDF with an embedded company logo. */
export async function createBrandedPdfFile(filename: string, lines: string[]): Promise<File> {
  const response = await fetch('/dow-elef-logo.jpg');
  if (!response.ok) throw new Error('Could not load the company logo for the verification PDF.');
  const jpegBytes = new Uint8Array(await response.arrayBuffer());
  const { width, height } = getJpegDimensions(jpegBytes);

  const pages: string[][] = [[]];
  let y = 680;
  lines.forEach((line) => {
    const isTitle = line === 'CARGO VERIFICATION FORM' || line === 'DELIVERY NOTE';
    const isQuestion = /^\d+\./.test(line);
    const maxChars = isTitle ? 58 : isQuestion ? 86 : 96;
    const rowHeight = isTitle ? 22 : isQuestion ? 24 : line ? 14 : 8;
    const wrappedCount = line ? Math.ceil(line.length / maxChars) : 1;
    const requiredHeight = rowHeight + Math.max(0, wrappedCount - 1) * 12;
    if (y - requiredHeight < 52) {
      pages.push([]);
      y = 680;
    }
    pages[pages.length - 1].push(line);
    y -= requiredHeight;
  });

  const pageIds = pages.map((_, index) => 3 + index * 2);
  const fontRegularId = 3 + pages.length * 2;
  const fontBoldId = fontRegularId + 1;
  const logoId = fontBoldId + 1;
  const objects: Uint8Array[] = [];
  const asciiObject = (id: number, value: string) => { objects[id] = encoder.encode(`${id} 0 obj\n${value}\nendobj\n`); };
  asciiObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  asciiObject(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);

  pages.forEach((page, index) => {
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    const content = makePageContent(page, index + 1, width, height).content;
    const contentBytes = encoder.encode(content);
    asciiObject(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> /XObject << /Logo ${logoId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    const prefix = encoder.encode(`${contentId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    const suffix = encoder.encode('\nendstream\nendobj\n');
    objects[contentId] = new Uint8Array(prefix.length + contentBytes.length + suffix.length);
    objects[contentId].set(prefix);
    objects[contentId].set(contentBytes, prefix.length);
    objects[contentId].set(suffix, prefix.length + contentBytes.length);
  });

  asciiObject(fontRegularId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  asciiObject(fontBoldId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const imagePrefix = encoder.encode(`${logoId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
  const imageSuffix = encoder.encode('\nendstream\nendobj\n');
  objects[logoId] = new Uint8Array(imagePrefix.length + jpegBytes.length + imageSuffix.length);
  objects[logoId].set(imagePrefix);
  objects[logoId].set(jpegBytes, imagePrefix.length);
  objects[logoId].set(imageSuffix, imagePrefix.length + jpegBytes.length);

  const parts: Uint8Array[] = [encoder.encode('%PDF-1.4\n')];
  const offsets = [0];
  let offset = parts[0].length;
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = offset;
    parts.push(objects[id]);
    offset += objects[id].length;
  }
  const xrefOffset = offset;
  const xref = [`xref\n0 ${objects.length}\n0000000000 65535 f \n`];
  for (let id = 1; id < objects.length; id += 1) xref.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  parts.push(encoder.encode(`${xref.join('')}trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));

  const pdfBytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  parts.forEach((part) => { pdfBytes.set(part, cursor); cursor += part.length; });
  return new File([pdfBytes], filename, { type: 'application/pdf' });
}
