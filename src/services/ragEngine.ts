import type { DocumentChunk, IndexedDocument, SourceCitation } from '../types/keman';

// Stopwords bilingues Français + Wolof pour le scoring TF-IDF local hors-ligne
const FRENCH_STOPWORDS = new Set([
  'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'ou', 'en', 'dans', 'pour',
  'avec', 'sur', 'par', 'est', 'sont', 'etre', 'avoir', 'aux', 'au', 'ce', 'cet', 'cette',
  'ces', 'qui', 'que', 'quoi', 'dont', 'ou', 'mais', 'donc', 'or', 'ni', 'car', 'plus',
  'moins', 'tres', 'tout', 'tous', 'toute', 'toutes', 'mon', 'ton', 'son', 'mes', 'tes',
  'ses', 'notre', 'votre', 'leur', 'leurs', 'il', 'elle', 'ils', 'elles', 'nous', 'vous',
  'je', 'tu', 'on', 'se', 'sa', 'si', 'ne', 'pas', 'a', 'y', 'fait', 'faire', 'comme',
  'ete', 'etait', 'sera', 'peut', 'entre', 'vers', 'sans', 'sous', 'chez', 'apres', 'avant',
]);

const WOLOF_STOPWORDS = new Set([
  'ci', 'bi', 'gi', 'ji', 'ki', 'li', 'mi', 'si', 'wi', 'yi', 'ba', 'ga', 'ja', 'ka',
  'la', 'ma', 'sa', 'wa', 'ya', 'ak', 'ne', 'di', 'dafa', 'dina', 'na', 'nga', 'nu',
  'ko', 'leen', 'ku', 'lu', 'fu', 'mu', 'su', 'bu', 'gu', 'ju', 'wu', 'yu', 'rek',
  'rekk', 'lool', 'ag', 'ndax', 'ngir', 'ba', 'te', 'waaye', 'walla', 'am', 'ul', 'wul',
]);

// Pont lexical bilingue FR <-> WO (sans cliché, ancré dans le lexique réel)
const BILINGUAL_BRIDGES: Record<string, string[]> = {
  teranga: ['hospitalite', 'accueil', 'partage', 'generosite', 'dignité', 'dignite'],
  hospitalite: ['teranga', 'accueil', 'partage'],
  accueil: ['teranga', 'hospitalite', 'dalal'],
  jamm: ['paix', 'serenite', 'concorde', 'harmonie'],
  paix: ['jamm', 'concorde', 'serenite'],
  xalaat: ['reflexion', 'pensee', 'idee', 'meditation', 'analyse'],
  reflexion: ['xalaat', 'pensee', 'analyse'],
  waxtaan: ['dialogue', 'discussion', 'echange', 'conversation', 'parole'],
  dialogue: ['waxtaan', 'discussion', 'echange'],
  liggeey: ['travail', 'effort', 'oeuvre', 'labeur'],
  travail: ['liggeey', 'effort', 'projet'],
  mbootaay: ['association', 'collectif', 'communaute', 'assemblee'],
  communaute: ['mbootaay', 'collectif', 'mbokk'],
  cosaani: ['histoire', 'origine', 'tradition', 'patrimoine', 'memoire'],
  patrimoine: ['cosaani', 'histoire', 'memoire', 'heritage'],
  gestu: ['recherche', 'enquete', 'etude', 'exploration'],
  recherche: ['gestu', 'etude', 'analyse'],
  ndaw: ['jeunesse', 'ambassadeur', 'delegue'],
  jeunesse: ['ndaw', 'etudiant', 'avenir'],
};

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ñ/g, 'n')
    .replace(/ŋ/g, 'n')
    .replace(/[^\w\s'-]/g, ' ');
}

export function tokenizeBilingual(input: string): string[] {
  const normalized = normalizeText(input);
  const rawTokens = normalized.split(/[\s'’_-]+/).filter((t) => t.length >= 2);
  return rawTokens.filter(
    (token) => !FRENCH_STOPWORDS.has(token) && !WOLOF_STOPWORDS.has(token)
  );
}

export function expandQueryTokens(tokens: string[]): string[] {
  const expanded = new Set<string>(tokens);
  for (const t of tokens) {
    const bridge = BILINGUAL_BRIDGES[t];
    if (bridge) {
      bridge.forEach((b) => expanded.add(normalizeText(b).trim()));
    }
  }
  return Array.from(expanded);
}

export function splitIntoChunks(
  doc: Pick<IndexedDocument, 'id' | 'name' | 'folderPath' | 'fullText'>,
  maxChars = 680,
  overlapChars = 100
): DocumentChunk[] {
  const paragraphs = doc.fullText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const chunksText: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        chunksText.push(current.trim());
        current = '';
      }
      // Split long paragraph by sentences
      const sentences = para.split(/(?<=[.!?])\s+/);
      let buffer = '';
      for (const sentence of sentences) {
        if ((buffer + ' ' + sentence).length > maxChars && buffer) {
          chunksText.push(buffer.trim());
          buffer = buffer.slice(-overlapChars) + ' ' + sentence;
        } else {
          buffer = buffer ? `${buffer} ${sentence}` : sentence;
        }
      }
      if (buffer.trim()) chunksText.push(buffer.trim());
      continue;
    }

    if ((current + '\n\n' + para).length > maxChars && current) {
      chunksText.push(current.trim());
      const tail = current.slice(-overlapChars);
      current = `${tail}\n\n${para}`;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }

  if (current.trim()) {
    chunksText.push(current.trim());
  }

  if (chunksText.length === 0 && doc.fullText.trim()) {
    chunksText.push(doc.fullText.trim());
  }

  return chunksText.map((text, chunkIndex) => {
    const tokens = tokenizeBilingual(`${doc.name} ${doc.folderPath} ${text}`);
    const termFreq: Record<string, number> = {};
    for (const token of tokens) {
      termFreq[token] = (termFreq[token] ?? 0) + 1;
    }
    return {
      id: `${doc.id}::chunk_${chunkIndex}`,
      documentId: doc.id,
      documentName: doc.name,
      folderPath: doc.folderPath,
      chunkIndex,
      text,
      termFreq,
      tokenCount: tokens.length || 1,
    };
  });
}

export function searchLocalRag(
  query: string,
  chunks: DocumentChunk[],
  topK = 5
): SourceCitation[] {
  if (chunks.length === 0) return [];

  const baseTokens = tokenizeBilingual(query);
  if (baseTokens.length === 0) return [];
  const queryTokens = expandQueryTokens(baseTokens);

  const totalChunks = chunks.length;
  const avgDocLen =
    chunks.reduce((sum, c) => sum + c.tokenCount, 0) / Math.max(1, totalChunks);

  // Document frequency across chunks for IDF
  const docFreq: Record<string, number> = {};
  for (const token of queryTokens) {
    let df = 0;
    for (const chunk of chunks) {
      if ((chunk.termFreq[token] ?? 0) > 0) df++;
    }
    docFreq[token] = df;
  }

  const k1 = 1.4;
  const b = 0.72;

  const scored: SourceCitation[] = [];

  for (const chunk of chunks) {
    let score = 0;
    const normalizedName = normalizeText(chunk.documentName);

    for (const token of queryTokens) {
      const tf = chunk.termFreq[token] ?? 0;
      const isOriginal = baseTokens.includes(token);
      const weight = isOriginal ? 1.0 : 0.65;

      if (tf > 0) {
        const df = docFreq[token] || 1;
        const idf = Math.log(1 + (totalChunks - df + 0.5) / (df + 0.5));
        const bm25Tf =
          (tf * (k1 + 1)) /
          (tf + k1 * (1 - b + b * (chunk.tokenCount / avgDocLen)));
        score += idf * bm25Tf * weight;
      }

      if (normalizedName.includes(token)) {
        score += isOriginal ? 1.8 : 0.8;
      }
    }

    if (score > 0.15) {
      const excerpt =
        chunk.text.length > 210 ? `${chunk.text.slice(0, 207).trim()}...` : chunk.text;
      scored.push({
        documentId: chunk.documentId,
        documentName: chunk.documentName,
        folderPath: chunk.folderPath,
        chunkIndex: chunk.chunkIndex,
        score: Number(score.toFixed(2)),
        excerpt,
      });
    }
  }

  scored.sort((a, bScore) => bScore.score - a.score);
  return scored.slice(0, topK);
}

export function findMatchingDocuments(
  query: string,
  documents: IndexedDocument[]
): IndexedDocument[] {
  const normQuery = normalizeText(query);
  const queryTokens = tokenizeBilingual(query);

  const scored = documents
    .map((doc) => {
      const normName = normalizeText(doc.name);
      const normFolder = normalizeText(doc.folderPath);
      let score = 0;
      if (normQuery.includes(normName.replace(/\.[^.]+$/, ''))) {
        score += 10;
      }
      for (const token of queryTokens) {
        if (normName.includes(token)) score += 3;
        if (normFolder.includes(token)) score += 1.5;
        if (normalizeText(doc.fullText).includes(token)) score += 0.5;
      }
      return { doc, score };
    })
    .filter((item) => item.score >= 2.5)
    .sort((a, b) => b.score - a.score);

  return scored.map((s) => s.doc);
}
