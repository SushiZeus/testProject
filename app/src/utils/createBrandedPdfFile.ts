import type { DeliveryNoteFormData, ShipmentFile } from '@/types';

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

const pdfSafe = (value: string | undefined) => escapePdfText(value?.trim() || '-');
const pdfColor = (r: number, g: number, b: number) => `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;

function addPdfText(commands: string[], x: number, y: number, value: string, size = 9, color = '0.16 0.18 0.22', bold = false) {
  commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${pdfSafe(value)}) Tj ET`);
}

function addPdfRect(commands: string[], x: number, y: number, width: number, height: number, fill: string, stroke?: string) {
  commands.push(`${fill} rg ${x} ${y} ${width} ${height} re f`);
  if (stroke) commands.push(`${stroke} RG 0.65 w ${x} ${y} ${width} ${height} re S`);
}

function wrapPdfValue(value: string, maxCharacters: number) {
  const words = (value.trim() || '—').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxCharacters && line) { lines.push(line); line = word; }
    else line = next;
  });
  if (line) lines.push(line);
  return lines;
}

function makeDeliveryNotePage(file: ShipmentFile, form: DeliveryNoteFormData, logoWidth: number, logoHeight: number) {
  const commands: string[] = [];
  const navy = pdfColor(43, 49, 142);
  const orange = pdfColor(244, 119, 33);
  const paleBlue = pdfColor(244, 246, 252);
  const lineColor = pdfColor(216, 221, 234);
  const gray = pdfColor(86, 93, 108);
  const left = 36;
  const right = 559;
  const contentWidth = right - left;
  const logoW = 240;
  const logoH = Math.round(logoW * logoHeight / logoWidth);

  commands.push(`q ${logoW} 0 0 ${logoH} ${left} 756 cm /Logo Do Q`);
  addPdfText(commands, 326, 805, 'DELIVERY NOTE', 16, navy, true);
  addPdfText(commands, 326, 786, 'GOODS DELIVERY AND RECEIPT', 8, gray, true);
  addPdfText(commands, 326, 765, `FILE NO: ${file.fileNumber}`, 9, navy, true);
  commands.push(`${orange} RG 2 w ${left} 744 m ${right} 744 l S`);
  addPdfText(commands, left, 727, 'DOW ELEF INTERNATIONAL (T) LTD', 8, gray, true);

  const field = (x: number, top: number, width: number, height: number, label: string, value: string) => {
    addPdfRect(commands, x, top - height, width, height, paleBlue, lineColor);
    addPdfText(commands, x + 8, top - 13, label.toUpperCase(), 6.5, navy, true);
    wrapPdfValue(value, Math.max(12, Math.floor((width - 16) / 4.5))).slice(0, 2).forEach((line, index) =>
      addPdfText(commands, x + 8, top - 25 - index * 10, line, 8.5, pdfColor(35, 38, 48))
    );
  };

  field(left, 714, 169, 34, 'Delivery note no.', form.noteNumber);
  field(left + 177, 714, 169, 34, 'Date of delivery', form.dateOfDelivery);
  field(left + 354, 714, 169, 34, 'B/L or AWB no.', form.blAwbNumber);
  field(left, 674, 169, 38, 'Company / dealer', form.companyDealer);
  field(left + 177, 674, 169, 38, 'Contact person', form.contactPerson);
  field(left + 354, 674, 169, 38, 'Phone', form.recipientPhone);
  field(left, 630, contentWidth, 42, 'Delivery address', form.deliveryAddress);

  const section = (y: number, title: string) => {
    addPdfRect(commands, left, y - 17, contentWidth, 19, navy);
    addPdfText(commands, left + 8, y - 12, title.toUpperCase(), 8, '1 1 1', true);
  };
  section(574, 'Items delivered');

  const tableTop = 551;
  const itemRowHeight = 30;
  const colX = [left, left + 34, left + 319, left + 399, right];
  addPdfRect(commands, left, tableTop - 22, contentWidth, 22, pdfColor(255, 241, 230));
  addPdfText(commands, colX[0] + 7, tableTop - 15, 'NO.', 7, navy, true);
  addPdfText(commands, colX[1] + 7, tableTop - 15, 'DESCRIPTION', 7, navy, true);
  addPdfText(commands, colX[2] + 7, tableTop - 15, 'QUANTITY', 7, navy, true);
  addPdfText(commands, colX[3] + 7, tableTop - 15, 'UNIT OF MEASURE', 7, navy, true);
  const items = (form.items || []).filter((item) =>
    item.description.trim() || item.quantity.trim() || item.unitOfMeasure.trim()
  );
  items.forEach((item, index) => {
    const rowTop = tableTop - 22 - index * itemRowHeight;
    const rowBottom = rowTop - itemRowHeight;
    if (index % 2 === 0) addPdfRect(commands, left, rowBottom, contentWidth, itemRowHeight, paleBlue);
    commands.push(`${lineColor} RG 0.55 w ${left} ${rowBottom} m ${right} ${rowBottom} l S`);
    commands.push(`${lineColor} RG 0.55 w ${colX[1]} ${rowBottom} m ${colX[1]} ${rowTop} l S`);
    commands.push(`${lineColor} RG 0.55 w ${colX[2]} ${rowBottom} m ${colX[2]} ${rowTop} l S`);
    commands.push(`${lineColor} RG 0.55 w ${colX[3]} ${rowBottom} m ${colX[3]} ${rowTop} l S`);
    addPdfText(commands, colX[0] + 10, rowTop - 18, String(index + 1), 8, navy, true);
    if (item.description.trim()) wrapPdfValue(item.description, 48).slice(0, 2).forEach((line, lineIndex) => addPdfText(commands, colX[1] + 7, rowTop - 12 - lineIndex * 10, line, 7.5));
    if (item.quantity.trim()) addPdfText(commands, colX[2] + 7, rowTop - 18, item.quantity, 8);
    if (item.unitOfMeasure.trim()) wrapPdfValue(item.unitOfMeasure, 20).slice(0, 2).forEach((line, lineIndex) => addPdfText(commands, colX[3] + 7, rowTop - 12 - lineIndex * 10, line, 7.5));
  });
  const tableBottom = tableTop - 22 - items.length * itemRowHeight;
  const tableHeight = tableTop - tableBottom;
  commands.push(`${lineColor} RG 0.65 w ${left} ${tableBottom} ${contentWidth} ${tableHeight} re S`);

  const conditionSectionY = tableBottom - 16;
  section(conditionSectionY, 'Condition on delivery');
  const checkbox = (y: number, checked: boolean, label: string) => {
    addPdfRect(commands, left + 3, y - 2, 10, 10, '1 1 1', orange);
    if (checked) {
      commands.push(`${navy} RG 1.4 w ${left + 5} ${y + 2} m ${left + 8} ${y - 1} l ${left + 12} ${y + 5} l S`);
    }
    addPdfText(commands, left + 21, y, label, 8.5, pdfColor(43, 46, 56));
  };
  checkbox(conditionSectionY - 28, form.conditionGood, 'All units delivered in good condition, with no visible damage');
  checkbox(conditionSectionY - 45, form.quantityConfirmed, 'Units delivered as per quantity stated above');
  field(left, conditionSectionY - 55, contentWidth, 36, 'Remarks / discrepancies', form.remarksDiscrepancies || 'None');

  const dispatchSectionY = conditionSectionY - 101;
  section(dispatchSectionY, 'Dispatch details');
  const dispatchFieldTop = dispatchSectionY - 23;
  field(left, dispatchFieldTop, 123, 38, 'Dispatched from', form.dispatchedFrom);
  field(left + 132, dispatchFieldTop, 123, 38, 'Truck number', form.truckNumber);
  field(left + 264, dispatchFieldTop, 123, 38, 'Driver name', form.driverName);
  field(left + 396, dispatchFieldTop, 127, 38, 'Driver phone', form.driverPhone);

  const signatureSectionY = dispatchSectionY - 77;
  section(signatureSectionY, 'Authorisation and receipt');
  const signatureCard = (x: number, top: number, title: string, name: string, role: string, mobile: string, date: string) => {
    const width = 253;
    const bottom = top - 139;
    addPdfRect(commands, x, bottom, width, top - bottom, '1 1 1', lineColor);
    addPdfRect(commands, x, top - 24, width, 24, pdfColor(255, 241, 230));
    addPdfText(commands, x + 9, top - 16, title, 8, navy, true);
    addPdfText(commands, x + 9, top - 39, `Name: ${name || '________________________________'}`, 8, pdfColor(35, 38, 48));
    addPdfText(commands, x + 9, top - 56, `Title: ${role || '________________________________'}`, 8, pdfColor(35, 38, 48));
    addPdfText(commands, x + 9, top - 73, `Mobile: ${mobile || '________________________'}`, 8, pdfColor(35, 38, 48));
    commands.push(`${lineColor} RG 0.65 w ${x + 9} ${top - 91} m ${x + width - 9} ${top - 91} l S`);
    addPdfText(commands, x + 9, top - 103, 'SIGNATURE', 6.5, gray, true);
    addPdfText(commands, x + 9, top - 120, `Date: ${date || '________________'}`, 8, pdfColor(35, 38, 48));
    addPdfText(commands, x + 9, bottom + 8, 'COMPANY STAMP', 6.5, gray, true);
  };
  const signatureCardTop = signatureSectionY - 24;
  signatureCard(left, signatureCardTop, 'DISPATCHED BY - DOW ELEF', form.deliveredByName, form.deliveredByTitle, form.dispatchedByMobile, form.deliveredDate);
  signatureCard(left + 270, signatureCardTop, 'RECEIVED BY - CLIENT', form.receivedByName, form.receivedByTitle, form.receivedByMobile, form.receivedDate);

  commands.push(`${orange} RG 1.5 w ${left} 66 m ${right} 66 l S`);
  addPdfText(commands, left, 50, 'DOW ELEF INTERNATIONAL (T) LTD  |  DELIVERY NOTE', 7, navy, true);
  addPdfText(commands, 503, 50, 'Page 1 of 1', 7, gray);
  return commands.join('\n');
}

/** Generates a compact, branded single-page delivery note PDF with the completed form details. */
export async function createDeliveryNotePdfFile(filename: string, file: ShipmentFile, form: DeliveryNoteFormData): Promise<File> {
  const response = await fetch('/dow-elef-logo.jpg');
  if (!response.ok) throw new Error('Could not load the company logo for the delivery note PDF.');
  const jpegBytes = new Uint8Array(await response.arrayBuffer());
  const { width, height } = getJpegDimensions(jpegBytes);
  const pageId = 3;
  const contentId = 4;
  const fontRegularId = 5;
  const fontBoldId = 6;
  const logoId = 7;
  const contentBytes = encoder.encode(makeDeliveryNotePage(file, form, width, height));
  const objects: Uint8Array[] = [];
  const asciiObject = (id: number, value: string) => { objects[id] = encoder.encode(`${id} 0 obj\n${value}\nendobj\n`); };
  asciiObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  asciiObject(2, `<< /Type /Pages /Kids [${pageId} 0 R] /Count 1 >>`);
  asciiObject(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> /XObject << /Logo ${logoId} 0 R >> >> /Contents ${contentId} 0 R >>`);
  const contentPrefix = encoder.encode(`${contentId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  const contentSuffix = encoder.encode('\nendstream\nendobj\n');
  objects[contentId] = new Uint8Array(contentPrefix.length + contentBytes.length + contentSuffix.length);
  objects[contentId].set(contentPrefix);
  objects[contentId].set(contentBytes, contentPrefix.length);
  objects[contentId].set(contentSuffix, contentPrefix.length + contentBytes.length);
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
  for (let id = 1; id < objects.length; id += 1) { offsets[id] = offset; parts.push(objects[id]); offset += objects[id].length; }
  const xrefOffset = offset;
  const xref = [`xref\n0 ${objects.length}\n0000000000 65535 f \n`];
  for (let id = 1; id < objects.length; id += 1) xref.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  parts.push(encoder.encode(`${xref.join('')}trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));
  const pdfBytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  parts.forEach((part) => { pdfBytes.set(part, cursor); cursor += part.length; });
  return new File([pdfBytes], filename, { type: 'application/pdf' });
}
