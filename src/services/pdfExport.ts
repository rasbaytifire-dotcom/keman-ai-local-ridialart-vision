import { jsPDF } from 'jspdf';
import type { SourceCitation } from '../types/keman';

export function exportStructuredPdf(options: {
  title: string;
  body: string;
  citations?: SourceCitation[];
  filename?: string;
}): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const maxLineWidth = pageWidth - margin * 2;
  let y = 18;

  const addHeader = () => {
    doc.setFillColor(17, 17, 27);
    doc.rect(0, 0, pageWidth, 26, 'F');
    doc.setFillColor(245, 158, 11);
    doc.rect(0, 25, pageWidth, 1.2, 'F');

    doc.setTextColor(245, 158, 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('STUDIO RIDIALART-VISION', margin, 11);

    doc.setTextColor(205, 214, 244);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Keman AI Local — Rapport & Synthèse Hors-Ligne', margin, 17.5);

    const dateLabel = new Date().toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    doc.text(dateLabel, pageWidth - margin, 17.5, { align: 'right' });
    y = 36;
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 18) {
      doc.addPage();
      addHeader();
    }
  };

  addHeader();

  // Document Title
  doc.setTextColor(24, 24, 37);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  const titleLines = doc.splitTextToSize(options.title, maxLineWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 6.5 + 4;

  doc.setDrawColor(210, 214, 224);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  // Body lines with lightweight Markdown heading recognition
  const cleanBody = options.body
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

  const paragraphs = cleanBody.split('\n');
  for (const rawLine of paragraphs) {
    const line = rawLine.trim();
    if (!line) {
      y += 3.5;
      continue;
    }

    if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      const heading = line.replace(/^#+\s*/, '');
      ensureSpace(12);
      y += 2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(30, 41, 59);
      const wrapped = doc.splitTextToSize(heading, maxLineWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 5.5 + 2;
      continue;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(45, 52, 70);
    const wrapped = doc.splitTextToSize(line, maxLineWidth);
    ensureSpace(wrapped.length * 5 + 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.8 + 1.5;
  }

  if (options.citations && options.citations.length > 0) {
    ensureSpace(22);
    y += 6;
    doc.setDrawColor(210, 214, 224);
    doc.line(margin, y, pageWidth - margin, y);
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(24, 24, 37);
    doc.text('Sources locales vérifiées', margin, y);
    y += 6;

    const seen = new Set<string>();
    for (const c of options.citations) {
      const key = `${c.folderPath}/${c.documentName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ensureSpace(10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      const srcLine = `• ${c.folderPath}/${c.documentName} (Segment #${c.chunkIndex + 1} · Pertinence ${c.score})`;
      const wrapped = doc.splitTextToSize(srcLine, maxLineWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 4.5 + 1;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 138, 156);
    doc.text(
      `Studio RidiaLArt-Vision · Keman AI Local · Page ${p}/${totalPages}`,
      pageWidth / 2,
      pageHeight - 9,
      { align: 'center' }
    );
  }

  const safeName =
    (options.filename || options.title || 'rapport_keman_ai')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) + '.pdf';

  doc.save(safeName);
  return safeName;
}
