import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { KnowledgeSheet, SupportedExtension } from '../types/keman';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const SUPPORTED_EXTENSIONS = new Set<string>([
  'txt',
  'md',
  'srt',
  'vtt',
  'json',
  'csv',
  'lrc',
  'pdf',
  'docx',
]);

export function getExtension(filename: string): SupportedExtension | null {
  const parts = filename.toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1];
  return SUPPORTED_EXTENSIONS.has(ext) ? (ext as SupportedExtension) : null;
}

function cleanSubtitles(raw: string, isVtt: boolean): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const cleaned: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
        cleaned.push('');
      }
      continue;
    }
    if (isVtt && (trimmed.startsWith('WEBVTT') || trimmed.startsWith('NOTE'))) continue;
    if (/^\d+$/.test(trimmed)) continue;
    if (/\d{2}:\d{2}[:.]\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}[:.]\d{2}/.test(trimmed)) continue;
    if (/^\d{2}:\d{2}\.\d{3}\s*-->/.test(trimmed)) continue;
    cleaned.push(trimmed.replace(/<[^>]+>/g, ''));
  }
  return cleaned.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function cleanLrc(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim())
    .filter(Boolean)
    .join('\n');
}

function formatJsonToText(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    const flatten = (val: unknown, prefix = ''): string[] => {
      if (val === null || val === undefined) return [];
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        return [prefix ? `${prefix}: ${String(val)}` : String(val)];
      }
      if (Array.isArray(val)) {
        return val.flatMap((item, idx) => flatten(item, prefix ? `${prefix}[${idx}]` : `[${idx}]`));
      }
      if (typeof val === 'object') {
        return Object.entries(val as Record<string, unknown>).flatMap(([k, v]) =>
          flatten(v, prefix ? `${prefix} · ${k}` : k)
        );
      }
      return [];
    };
    return flatten(parsed).join('\n');
  } catch {
    return raw;
  }
}

function formatCsvToText(raw: string): string {
  const rows = raw.replace(/\r\n/g, '\n').split('\n').filter((r) => r.trim().length > 0);
  if (rows.length === 0) return '';
  const headers = rows[0].split(/[,;]/).map((h) => h.trim().replace(/^"|"$/g, ''));
  if (rows.length === 1) return headers.join(' · ');
  return rows
    .slice(1)
    .map((row) => {
      const cols = row.split(/[,;]/).map((c) => c.trim().replace(/^"|"$/g, ''));
      return cols
        .map((c, idx) => (headers[idx] ? `${headers[idx]}: ${c}` : c))
        .filter((entry) => !entry.endsWith(': '))
        .join(' | ');
    })
    .join('\n');
}

async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Fichier word/document.xml introuvable dans cette archive DOCX.');
  }
  const xmlText = await docFile.async('text');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
  if (paragraphs.length === 0) {
    // Fallback without namespace prefix if needed
    const allTexts = Array.from(xmlDoc.getElementsByTagName('t')).map((el) => el.textContent ?? '');
    return allTexts.join(' ').trim();
  }
  const lines = paragraphs
    .map((p) => {
      const runs = Array.from(p.getElementsByTagName('w:t'));
      return runs.map((t) => t.textContent ?? '').join('');
    })
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.join('\n\n');
}

async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  try {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageText) {
        pages.push(`[Page ${i}]\n${pageText}`);
      }
    }
    const result = pages.join('\n\n').trim();
    if (result.length > 0) return result;
  } catch {
    // Fallback to lightweight UTF-8 / text stream scan if PDF worker fails in restricted sandbox
  }

  const raw = new TextDecoder('latin1').decode(buffer);
  const matches = raw.match(/\(([^()\\]{3,})\)/g) ?? [];
  const extracted = matches
    .map((m) => m.slice(1, -1).replace(/\\[nrt]/g, ' ').trim())
    .filter((s) => /[a-zA-ZÀ-ÿ0-9]{3,}/.test(s))
    .join(' ');
  if (!extracted) {
    throw new Error('Impossible d’extraire du texte exploitable depuis ce PDF (document scanné ou chiffré).');
  }
  return extracted;
}

export async function extractTextFromFile(
  file: File
): Promise<{ text: string; extension: SupportedExtension }> {
  const extension = getExtension(file.name);
  if (!extension) {
    throw new Error(`Format non pris en charge : ${file.name}`);
  }

  if (extension === 'docx') {
    const buf = await file.arrayBuffer();
    const text = await extractDocxText(buf);
    return { text, extension };
  }

  if (extension === 'pdf') {
    const buf = await file.arrayBuffer();
    const text = await extractPdfText(buf);
    return { text, extension };
  }

  const raw = await file.text();
  switch (extension) {
    case 'srt':
      return { text: cleanSubtitles(raw, false), extension };
    case 'vtt':
      return { text: cleanSubtitles(raw, true), extension };
    case 'lrc':
      return { text: cleanLrc(raw), extension };
    case 'json':
      return { text: formatJsonToText(raw), extension };
    case 'csv':
      return { text: formatCsvToText(raw), extension };
    default:
      return { text: raw.replace(/\r\n/g, '\n').trim(), extension };
  }
}

export async function parseCulturalSheetsFile(file: File): Promise<KnowledgeSheet[]> {
  const ext = getExtension(file.name);
  const raw = await file.text();
  const now = Date.now();

  if (ext === 'json') {
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    return items
      .filter((item) => item && (item.title || item.titre) && (item.content || item.contenu))
      .map((item, idx) => ({
        id: `sheet_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        title: String(item.title ?? item.titre),
        regionOrTheme: String(item.regionOrTheme ?? item.theme ?? item.categorie ?? 'Patrimoine & Culture'),
        language: (item.language ?? item.langue ?? 'fr/wo') as 'fr' | 'wo' | 'fr/wo',
        content: String(item.content ?? item.contenu),
        sourceFormat: 'json' as const,
        importedAt: now,
      }));
  }

  // Markdown sheet(s) separated by "---" or "# "
  const sections = raw
    .replace(/\r\n/g, '\n')
    .split(/\n(?=##?\s+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sections.length === 0) {
    throw new Error('La fiche culturelle Markdown est vide.');
  }

  return sections.map((sec, idx) => {
    const lines = sec.split('\n');
    const titleLine = lines[0].replace(/^#+\s*/, '').trim();
    const body = lines.slice(1).join('\n').trim() || sec;
    return {
      id: `sheet_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      title: titleLine || file.name.replace(/\.[^.]+$/, ''),
      regionOrTheme: 'Fiche culturelle importée',
      language: 'fr/wo' as const,
      content: body,
      sourceFormat: 'md' as const,
      importedAt: now,
    };
  });
}
