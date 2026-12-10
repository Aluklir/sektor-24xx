// Small, dependency-free Markdown renderer for authored game text.
// Raw HTML is always escaped; only http(s) links are emitted.
const escape = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function inline(source) {
  let text = escape(source);
  const code = [];
  text = text.replace(/`([^`\n]+)`/g, (_, value) => {
    const token = `\u0000CODE${code.length}\u0000`;
    code.push('<code>' + value + '</code>');
    return token;
  });
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  text = text.replace(/_([^_\n]+)_/g, '<em>$1</em>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => code[Number(index)] || '');
  return text;
}

export function renderMarkdown(value) {
  const source = String(value ?? '').replace(/\r\n?/g, '\n');
  if (!source.trim()) return '';
  const lines = source.split('\n');
  const out = [];
  let paragraph = [];
  let list = null;
  let fence = null;
  let codeLines = [];
  const flushParagraph = () => {
    if (paragraph.length) {
      out.push('<p>' + paragraph.map(inline).join('<br>') + '</p>');
      paragraph = [];
    }
  };
  const flushList = () => {
    if (!list) return;
    out.push('<' + list.kind + '>' + list.items.map(item => '<li>' + inline(item) + '</li>').join('') + '</' + list.kind + '>');
    list = null;
  };
  const flushCode = () => {
    if (fence !== null) out.push('<pre><code' + (fence ? ' class="language-' + escape(fence) + '"' : '') + '>' + escape(codeLines.join('\n')) + '</code></pre>');
    fence = null;
    codeLines = [];
  };
  for (const line of lines) {
    if (fence !== null) {
      if (/^\s*```/.test(line)) flushCode();
      else codeLines.push(line);
      continue;
    }
    const fenceMatch = line.match(/^\s*```\s*([\w-]*)\s*$/);
    if (fenceMatch) {
      flushParagraph();
      flushList();
      fence = fenceMatch[1] || '';
      continue;
    }
    const heading = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      out.push('<h' + level + '>' + inline(heading[2]) + '</h' + level + '>');
      continue;
    }
    if (/^\s*(?:---+|\*\s*\*\s*\*|___+)\s*$/.test(line)) {
      flushParagraph();
      flushList();
      out.push('<hr>');
      continue;
    }
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      flushList();
      out.push('<blockquote>' + inline(quote[1]) + '</blockquote>');
      continue;
    }
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    if (ordered || unordered) {
      flushParagraph();
      const kind = ordered ? 'ol' : 'ul';
      if (!list || list.kind !== kind) {
        flushList();
        list = {kind, items: []};
      }
      list.items.push((ordered || unordered)[1]);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  flushCode();
  return out.join('');
}
