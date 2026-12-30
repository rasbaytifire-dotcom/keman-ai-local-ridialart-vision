import type {
  ChatMessage,
  DocumentChunk,
  IndexedDocument,
  KnowledgeSheet,
  LocalModelInfo,
  SavedLocalFile,
  SourceCitation,
} from '../types/keman';
import { findMatchingDocuments, normalizeText, searchLocalRag } from './ragEngine';

export interface EngineResponse {
  content: string;
  citations: SourceCitation[];
  commandAction: ChatMessage['commandAction'];
  fileToSave?: SavedLocalFile;
}

function detectSaveCommand(
  prompt: string
): { folderPath: string; fileName: string; explicitBody?: string } | null {
  const saveRegex =
    /(?:sauvegarde|enregistre|ecris|écris|exporte)\s+(?:ce texte|cette reponse|cette réponse|le texte|ce rapport|ce poeme|ce poème)?\s*(?:dans|vers)?\s*([^\s]+)\s+(?:sous le nom|nomme|nommé|en tant que)\s+([^\s.,;!?]+)/i;
  const match = prompt.match(saveRegex);
  if (!match) return null;

  const folderPath = match[1].replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  let fileName = match[2].replace(/^["']|["']$/g, '');
  if (!/\.(txt|md)$/i.test(fileName)) {
    fileName = `${fileName}.md`;
  }
  return { folderPath, fileName };
}

function detectReportCommand(prompt: string): { targetQuery: string; mode: 'rapport' | 'resume' | 'analyse' } | null {
  const norm = normalizeText(prompt);
  const isReportAsk =
    /(cherche|trouve|ouvre|lis|analyse|resume|fais-moi un rapport|fais moi un rapport|rapport complet)/.test(
      norm
    ) && /(document|fichier|note|script|pdf|docx|rapport|analyse|resume)/.test(norm);

  if (!isReportAsk) return null;

  let mode: 'rapport' | 'resume' | 'analyse' = 'rapport';
  if (norm.includes('resume')) mode = 'resume';
  else if (norm.includes('analyse')) mode = 'analyse';

  const extracted = prompt
    .replace(
      /(cherche|trouve|ouvre|lis|mon|ma|mes|le|la|les|document|fichier|et|fais-moi|fais moi|un|une|rapport complet|rapport|résumé|resume|analyse|sur|de|du|des)/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  return { targetQuery: extracted || prompt, mode };
}

function detectCreativeCommand(prompt: string): boolean {
  const norm = normalizeText(prompt);
  return /(poeme|poem|script|voix off|voxart|dialogue|recit|conte|texte litteraire|tassu|slam|scenario)/.test(
    norm
  );
}

function extractKeySentences(text: string, maxSentences = 5): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
  if (sentences.length <= maxSentences) return sentences;

  // Pick representative sentences across beginning, middle, and end
  const picks: string[] = [];
  const step = Math.max(1, Math.floor(sentences.length / maxSentences));
  for (let i = 0; i < sentences.length && picks.length < maxSentences; i += step) {
    picks.push(sentences[i]);
  }
  return picks;
}

function buildStructuredReport(
  doc: IndexedDocument,
  mode: 'rapport' | 'resume' | 'analyse',
  modelName: string
): string {
  const wordCount = doc.fullText.split(/\s+/).filter(Boolean).length;
  const paragraphs = doc.fullText.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const keyPoints = extractKeySentences(doc.fullText, 5);
  const headerTitle =
    mode === 'resume'
      ? `Résumé structuré — ${doc.name}`
      : mode === 'analyse'
      ? `Analyse documentaire — ${doc.name}`
      : `Rapport complet — ${doc.name}`;

  return [
    `# ${headerTitle}`,
    ``,
    `**Source locale vérifiée :** \`${doc.folderPath}/${doc.name}\` (${doc.extension.toUpperCase()} · ${wordCount} mots · ${paragraphs.length} paragraphes · Modèle actif : ${modelName})`,
    ``,
    `## 1. Synthèse exécutive`,
    keyPoints[0]
      ? `Ce document conservé dans \`${doc.folderPath}\` traite principalement de : ${keyPoints[0]}`
      : `Document indexé localement et analysé intégralement hors-ligne.`,
    ``,
    `## 2. Points clés extraits du document`,
    ...(keyPoints.length > 0
      ? keyPoints.map((pt, i) => `${i + 1}. ${pt}`)
      : [`1. ${doc.fullText.slice(0, 320).trim()}...`]),
    ``,
    `## 3. Analyse & mise en perspective (Studio RidiaLArt-Vision)`,
    mode === 'analyse'
      ? `L'examen du texte montre une structure en ${paragraphs.length} séquences exploitables directement pour une narration, un dossier éditorial ou une adaptation sonore dans VoxArt Studio.`
      : `L'ensemble du contenu extrait est prêt pour une conservation en fichier \`.md\`, un export PDF avec en-tête Studio RidiaLArt-Vision ou un envoi vers VoxArt Studio.`,
    ``,
    `## 4. Extrait intégral de référence`,
    `> ${doc.fullText.slice(0, 620).replace(/\n/g, ' ').trim()}${doc.fullText.length > 620 ? '…' : ''}`,
  ].join('\n');
}

function buildCreativeResponse(
  prompt: string,
  citations: SourceCitation[],
  sheets: KnowledgeSheet[]
): string {
  const norm = normalizeText(prompt);
  const isPoem = /(poeme|poem|slam|tassu)/.test(norm);
  const culturalAnchor =
    sheets.length > 0
      ? sheets[0].title
      : 'Patrimoine oral et création contemporaine';

  if (isPoem) {
    return [
      `# Poème — Xalaat ci Jàmm (Méditation dans la paix)`,
      ``,
      `Nanga def, terre d'ombre claire et de vent salé,`,
      `Où chaque parole posée porte le poids du *waxtaan* vrai.`,
      `Sous le baobab des veillées et les néons calmes de Dakar,`,
      `Le *liggéey* patient trace le chemin sans bruit ni hasard.`,
      ``,
      `De Saint-Louis aux rives vertes de Casamance,`,
      `La *Teranga* demeure une promesse d'équilibre et de présence :`,
      `Offrir la place, écouter le souffle avant de répondre,`,
      `Garder la mémoire vive sans jamais la confondre.`,
      ``,
      `Jàmm rekk — que la paix guide le geste et la voix.`,
      ``,
      `*Texte formaté pour lecture vocale et intégration directe dans VoxArt Studio (${culturalAnchor}).*`,
    ].join('\n');
  }

  const contextNote =
    citations.length > 0
      ? `\n\n### Ancrage documentaire local\nLes éléments ci-dessus s'appuient sur \`${citations[0].folderPath}/${citations[0].documentName}\`.`
      : '';

  return [
    `# Script Voix Off — Studio RidiaLArt-Vision`,
    ``,
    `**[Intonation posée · Tempo modéré]**`,
    `« Jàmm rekk. Ce matin encore, la ville s'éveille avant les mots. »`,
    ``,
    `**[Pause 1s · Ambiance naturelle]**`,
    `« Ici, chaque création naît d'un *xalaat* patient — une réflexion ancrée dans le réel, loin des images figées. Qu'il s'agisse d'un récit documentaire ou d'une chronique sonore, la rigueur de la mémoire rejoint la clarté de la voix. »`,
    ``,
    `**[Transition musicale sobre]**`,
    `« *Liggéey ci jàmm* : travailler avec justesse, transmettre avec fidélité. »`,
    contextNote,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateOfflineResponse(params: {
  prompt: string;
  history: ChatMessage[];
  documents: IndexedDocument[];
  chunks: DocumentChunk[];
  sheets: KnowledgeSheet[];
  activeModel: LocalModelInfo;
  onStreamToken?: (partialText: string) => void;
}): Promise<EngineResponse> {
  const { prompt, history, documents, chunks, sheets, activeModel, onStreamToken } = params;

  let finalContent = '';
  let citations: SourceCitation[] = [];
  let commandAction: ChatMessage['commandAction'] = {
    type: 'general',
    label: 'Réponse locale',
  };
  let fileToSave: SavedLocalFile | undefined;

  // 1. Check Save Command
  const saveCmd = detectSaveCommand(prompt);
  if (saveCmd) {
    const lastAssistant = [...history].reverse().find((m) => m.role === 'assistant');
    const contentToSave = lastAssistant
      ? lastAssistant.content
      : `# Note enregistrée par Keman AI Local\n\n${prompt}`;
    const savedId = `saved_${Date.now()}`;
    fileToSave = {
      id: savedId,
      fileName: saveCmd.fileName,
      folderPath: saveCmd.folderPath,
      content: contentToSave,
      createdAt: Date.now(),
    };

    finalContent = [
      `# Sauvegarde locale effectuée`,
      ``,
      `Jàmm rekk. Le fichier a été enregistré dans votre espace local :`,
      `- **Dossier cible :** \`${saveCmd.folderPath}\``,
      `- **Nom du fichier :** \`${saveCmd.fileName}\``,
      `- **Taille :** ${new Blob([contentToSave]).size} octets`,
      ``,
      `Vous pouvez le retrouver à tout moment dans l'onglet **Documents & RAG > Fichiers enregistrés** ou le télécharger directement sur votre appareil.`,
    ].join('\n');

    commandAction = {
      type: 'save',
      label: `Enregistré : ${saveCmd.folderPath}/${saveCmd.fileName}`,
      savedFilePath: `${saveCmd.folderPath}/${saveCmd.fileName}`,
    };
  } else {
    // 2. Check Lecture & Rapport command
    const reportCmd = detectReportCommand(prompt);
    if (reportCmd) {
      const matchedDocs = findMatchingDocuments(reportCmd.targetQuery, documents);
      if (matchedDocs.length > 0) {
        const targetDoc = matchedDocs[0];
        finalContent = buildStructuredReport(targetDoc, reportCmd.mode, activeModel.name);
        citations = [
          {
            documentId: targetDoc.id,
            documentName: targetDoc.name,
            folderPath: targetDoc.folderPath,
            chunkIndex: 0,
            score: 9.8,
            excerpt: targetDoc.fullText.slice(0, 190).trim(),
          },
        ];
        commandAction = {
          type: 'report',
          label: `Rapport généré depuis ${targetDoc.name}`,
        };
      } else {
        finalContent = [
          `# Document introuvable dans l'index local`,
          ``,
          `Aucun fichier indexé ne correspond à « **${reportCmd.targetQuery}** ».`,
          ``,
          `Documents actuellement disponibles dans votre stockage local (${documents.length}) :`,
          ...documents.slice(0, 6).map((d) => `- \`${d.folderPath}/${d.name}\``),
          ``,
          `Importez votre fichier ou dossier dans l'onglet **Documents & RAG**, puis relancez votre demande.`,
        ].join('\n');
        commandAction = {
          type: 'report',
          label: 'Recherche documentaire locale',
        };
      }
    } else {
      // 3. Search Local RAG
      citations = searchLocalRag(prompt, chunks, 4);
      const isCreative = detectCreativeCommand(prompt);

      if (isCreative) {
        finalContent = buildCreativeResponse(prompt, citations, sheets);
        commandAction = {
          type: 'creative',
          label: 'Création prête pour VoxArt Studio',
        };
      } else if (citations.length > 0) {
        const uniqueDocs = new Map<string, SourceCitation>();
        for (const c of citations) {
          const key = `${c.folderPath}/${c.documentName}`;
          if (!uniqueDocs.has(key)) uniqueDocs.set(key, c);
        }

        const prevUserTurns = history.filter((m) => m.role === 'user').length;
        const contextNotice =
          prevUserTurns > 0
            ? `En tenant compte de la continuité de notre échange (${prevUserTurns} message${prevUserTurns > 1 ? 's' : ''} précédent${prevUserTurns > 1 ? 's' : ''}), voici l'analyse issue de vos documents locaux :`
            : `Voici les éléments extraits localement de vos dossiers et fiches culturelles :`;

        finalContent = [
          `Nanga def. ${contextNotice}`,
          ``,
          `## Synthèse documentaire`,
          ...citations.slice(0, 3).map((c, idx) => {
            const fullChunk = chunks.find(
              (ch) => ch.documentId === c.documentId && ch.chunkIndex === c.chunkIndex
            );
            return `**${idx + 1}. D'après \`${c.folderPath}/${c.documentName}\` :**\n${fullChunk?.text ?? c.excerpt}`;
          }),
          ``,
          `## Sources locales citées`,
          ...Array.from(uniqueDocs.values()).map(
            (s) => `- \`${s.folderPath}/${s.documentName}\` (Segment #${s.chunkIndex + 1} · Pertinence ${s.score})`
          ),
        ].join('\n\n');

        commandAction = {
          type: 'rag_qa',
          label: `${uniqueDocs.size} source${uniqueDocs.size > 1 ? 's' : ''} locale${uniqueDocs.size > 1 ? 's' : ''} citée${uniqueDocs.size > 1 ? 's' : ''}`,
        };
      } else {
        // Conversational bilingual fallback grounded in Keman AI identity
        const norm = normalizeText(prompt);
        if (/(bonjour|salut|nanga def|jamm|salam|comment ca va)/.test(norm)) {
          finalContent = [
            `Jàmm rekk ! Nanga def ? Je suis **Keman AI Local** (Studio RidiaLArt-Vision), exécuté localement sur votre appareil via **${activeModel.name}**.`,
            ``,
            `Je peux vous aider hors-ligne sur trois axes concrets :`,
            `1. **Explorer et analyser vos documents** (*« cherche mon document Note_Production_VoxArt et fais-moi un rapport complet »*).`,
            `2. **Rédiger avec justesse culturelle** (poèmes, scripts voix off, analyses bilingues français/wolof sans clichés).`,
            `3. **Sauvegarder et exporter** (*« sauvegarde ce texte dans Documents/MesEcrits sous le nom note.md »*, export PDF ou envoi vers **VoxArt Studio**).`,
          ].join('\n');
        } else {
          finalContent = [
            `### Réponse locale (${activeModel.name})`,
            ``,
            `J'ai analysé votre demande (« *${prompt.slice(0, 90)}${prompt.length > 90 ? '…' : ''}* ») dans le contexte de notre discussion hors-ligne.`,
            ``,
            `Aucun document local indexé ne contenait de correspondance directe pour ces termes précis. Pour ancrer la réponse dans vos fichiers :`,
            `- Ajoutez vos fichiers (\`.pdf\`, \`.docx\`, \`.txt\`, \`.md\`, \`.srt\`, \`.vtt\`, \`.json\`, \`.csv\`, \`.lrc\`) dans **Documents & RAG**.`,
            `- Ou demandez directement un **rapport complet** sur un document existant, ou la création d'un **script / poème** prêt pour **VoxArt Studio**.`,
          ].join('\n');
        }
      }
    }
  }

  // Real-time token streaming simulation matching MediaPipe LLM Inference streaming
  if (onStreamToken) {
    const tokens = finalContent.split(/(\s+)/);
    let acc = '';
    const batchSize = tokens.length > 180 ? 5 : 3;
    for (let i = 0; i < tokens.length; i += batchSize) {
      acc += tokens.slice(i, i + batchSize).join('');
      onStreamToken(acc);
      await new Promise((r) => setTimeout(r, 16));
    }
  }

  return {
    content: finalContent,
    citations,
    commandAction,
    fileToSave,
  };
}
