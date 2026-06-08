export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

/**
 * Provider-agnostic chat messages for summarizing a note change. We summarize
 * the *diff* when we have a prior version (what changed), else the full note.
 */
export function buildSummaryMessages(
  filename: string,
  changeText: string,
  isFullContent: boolean,
): ChatMessage[] {
  const system =
    'You summarize changes to a Markdown note for a personal knowledge base (Obsidian). ' +
    'Be concise. Use short Markdown bullet points. Preserve technical terms, code identifiers, ' +
    'and proper nouns exactly. Do not invent content that is not in the input. ' +
    'Reply in the same language as the note. Output only the bullet list, with no preamble or closing remarks.';

  const user = isFullContent
    ? `File: ${filename}\nThis note was newly added. Summarize its key points as bullets:\n\n${changeText}`
    : `File: ${filename}\nBelow is a unified diff of what changed upstream (lines starting with + were added, - were removed). Summarize what changed, as bullets:\n\n${changeText}`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}
