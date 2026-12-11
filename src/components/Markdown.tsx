import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/components/ui';

/**
 * Renders a simple subset of Markdown: headings (#, ##, ###), paragraphs,
 * bulleted (- or *) and numbered (1.) lists, horizontal rules (---), and
 * inline **bold** and *italic* / _italic_ text.
 */
export function Markdown({ source }: { source: string }) {
  return <View style={s.container}>{parseBlocks(source).map(renderBlock)}</View>;
}

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'rule' };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    if (list) blocks.push({ kind: 'list', ...list });
    paragraph = [];
    list = null;
  };

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);

    if (!line) {
      flush();
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flush();
      blocks.push({ kind: 'rule' });
    } else if (heading) {
      flush();
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
    } else if (bullet || numbered) {
      const ordered = !!numbered;
      if (paragraph.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
    } else if (list && list.items.length) {
      // A continuation line of the last list item.
      list.items[list.items.length - 1] += ` ${line}`;
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

/** Splits **bold**, *italic* and _italic_ spans into styled Text runs. */
function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const bold = match[1] ?? match[2];
    parts.push(
      <Text key={match.index} style={bold !== undefined ? s.bold : s.italic}>
        {bold ?? match[3] ?? match[4]}
      </Text>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function renderBlock(block: Block, index: number) {
  switch (block.kind) {
    case 'heading':
      return (
        <Text key={index} accessibilityRole="header" style={[s.heading, headingStyles[Math.min(block.level, 3) - 1]]}>
          {renderInline(block.text)}
        </Text>
      );
    case 'paragraph':
      return (
        <Text key={index} style={s.body}>
          {renderInline(block.text)}
        </Text>
      );
    case 'list':
      return (
        <View key={index} style={s.list}>
          {block.items.map((item, i) => (
            <View key={i} style={s.listItem}>
              <Text style={[s.body, s.marker]}>{block.ordered ? `${i + 1}.` : '•'}</Text>
              <Text style={[s.body, s.listText]}>{renderInline(item)}</Text>
            </View>
          ))}
        </View>
      );
    case 'rule':
      return <View key={index} style={s.rule} />;
  }
}

const s = StyleSheet.create({
  container: { gap: 10 },
  heading: { color: colors.text, fontWeight: '700', marginTop: 6 },
  h1: { fontSize: 22 },
  h2: { fontSize: 18 },
  h3: { fontSize: 16 },
  body: { fontSize: 15, lineHeight: 22, color: colors.text },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  list: { gap: 4 },
  listItem: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 16 },
  listText: { flex: 1 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 6 },
});

const headingStyles = [s.h1, s.h2, s.h3];
