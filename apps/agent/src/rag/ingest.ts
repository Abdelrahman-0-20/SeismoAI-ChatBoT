export type Visibility = 'public' | 'internal';
export type DocInput = { title: string; source: string; visibility: Visibility; text: string };
export type Chunk = { text: string; heading: string };

export type ChunkSink = {
  addDoc(doc: DocInput): string;
  addChunk(docId: string, docTitle: string, visibility: Visibility, index: number, text: string): void;
};

const MAX_WORDS = 400; // ~512 tokens at ~1.3 words/token headroom
const OVERLAP = 50;

function splitSections(text: string): { heading: string; body: string }[] {
  const sections: { heading: string; body: string }[] = [];
  let heading = '';
  let body = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) {
      if (body.trim()) sections.push({ heading, body });
      heading = line;
      body = '';
    } else body += line + '\n';
  }
  if (body.trim()) sections.push({ heading, body });
  return sections;
}

export function chunkText(text: string, maxWords = MAX_WORDS, overlap = OVERLAP): Chunk[] {
  const out: Chunk[] = [];
  for (const s of splitSections(text)) {
    const words = s.body.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    for (let i = 0; i < words.length; i += maxWords - overlap) {
      const slice = words.slice(i, i + maxWords);
      out.push({ heading: s.heading, text: (s.heading ? s.heading + '\n' : '') + slice.join(' ') });
      if (i + maxWords >= words.length) break;
    }
  }
  return out;
}

export function ingestDocument(store: ChunkSink, doc: DocInput): { docId: string; chunkCount: number } {
  const docId = store.addDoc(doc);
  const chunks = chunkText(doc.text);
  chunks.forEach((c, i) => store.addChunk(docId, doc.title, doc.visibility, i, c.text));
  return { docId, chunkCount: chunks.length };
}
