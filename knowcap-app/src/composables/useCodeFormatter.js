export function useCodeFormatting() {
    const formatHtml = (html) => {
        let formatted = '';
        let indent = 0;
        const tab = '  ';

        html = html.replace(/\s+/g, ' ').trim();

        const tokens = html.split(/(<[^>]*>)/);

        for (let i = 0; i < tokens.length; i++) {
            const token = tokens[i].trim();
            if (!token) continue;

            if (token.startsWith('<')) {
                const isClosingTag = token.startsWith('</');
                const isSelfClosing = token.endsWith('/>') || isSingleTag(token);

                if (isClosingTag) {
                    indent--;
                }

                formatted += tab.repeat(Math.max(0, indent)) + token + '\n';

                if (!isClosingTag && !isSelfClosing) {
                    indent++;
                }
            } else {
                if (token.length > 0) {
                    formatted += tab.repeat(indent) + token + '\n';
                }
            }
        }

        return formatted.trim();
    };

    const isSingleTag = (tag) => {
        const singleTags = ['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr'];
        const tagName = tag.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g, '$1').toLowerCase();
        return singleTags.includes(tagName);
    };

    const highlightTag = (tag) => {
        const escaped = tag.replace(/</g, '&lt;').replace(/>/g, '&gt;');

        return escaped
            .replace(/(&lt;!--.*?--&gt;)/g, '<span class="text-slate-500 italic">$1</span>')
            .replace(/(&lt;!DOCTYPE\s+[^&]*&gt;)/gi, '<span class="text-purple-400">$1</span>')
            .replace(/(&lt;\/?)([a-zA-Z][a-zA-Z0-9-]*)(.*?)(&gt;)/g, (_, open, tagName, attributes, close) => {
                const highlightedOpen = `<span class="text-blue-400">${open}</span>`;
                const highlightedTagName = `<span class="text-green-400">${tagName}</span>`;
                const highlightedClose = `<span class="text-blue-400">${close}</span>`;
                const highlightedAttributes = highlightAttributes(attributes);

                return highlightedOpen + highlightedTagName + highlightedAttributes + highlightedClose;
            });
    };

    const highlightAttributes = (attrs) => {
        if (!attrs.trim()) return attrs;

        return attrs.replace(/(\s+)([a-zA-Z-]+)(=)(["'])([^"']*)\4/g,
            '$1<span class="text-purple-400">$2</span><span class="text-slate-400">$3</span><span class="text-orange-400">$4$5$4</span>'
        );
    };

    const highlightContent = (content) => {
        const trimmed = content.trim();
        if (!trimmed) return content;

        // If it's just whitespace and content, highlight the content part
        const match = content.match(/^(\s*)(.+?)(\s*)$/);
        if (match) {
            const [, leadingSpace, text, trailingSpace] = match;
            return leadingSpace + `<span class="text-slate-200">${text}</span>` + trailingSpace;
        }

        return content;
    };

    const getHighlightedCode = (content) => {
        if (!content) return '';

        const formattedHtml = formatHtml(content);

        const lines = formattedHtml.split('\n');
        const highlightedLines = lines.map(line => {
            if (!line.trim()) return line;
            const tagMatch = line.match(/^(\s*)(<[^>]*>)(\s*)$/);
            if (tagMatch) {
                const [, indent, tag, trailing] = tagMatch;
                return indent + highlightTag(tag) + trailing;
            }

            const mixedMatch = line.match(/^(\s*)(<[^>]*>)(.*)$/);
            if (mixedMatch) {
                const [, indent, tag, content] = mixedMatch;
                return indent + highlightTag(tag) + highlightContent(content);
            }

            return highlightContent(line);
        });

        return highlightedLines.join('\n');
    };

    const getCodeStats = (content) => {
        if (!content) return '0 lines';

        const lines = content.split('\n').length;
        const chars = content.length;

        if (chars < 1000) {
            return `${lines} lines, ${chars} chars`;
        } else if (chars < 1000000) {
            return `${lines} lines, ${(chars / 1000).toFixed(1)}k chars`;
        } else {
            return `${lines} lines, ${(chars / 1000000).toFixed(1)}M chars`;
        }
    };

    return {
        formatHtml,
        getHighlightedCode,
        getCodeStats,
    };
}