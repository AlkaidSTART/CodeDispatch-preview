import type { ReactNode } from 'react'

interface MarkdownContentProps {
  content?: string
  emptyText?: string
}

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'quote'; lines: string[] }
  | { type: 'ul'; items: { text: string; checked?: boolean }[] }
  | { type: 'ol'; items: string[] }
  | { type: 'hr' }
  | { type: 'paragraph'; lines: string[] }

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = []
  const pattern =
    /(`[^`]+`)|(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(\*\*([^*]+)\*\*)|(~~([^~]+)~~)|(\*([^*]+)\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let index = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index))
    }
    const key = `${keyPrefix}-${index++}`
    if (match[1]) {
      tokens.push(
        <code
          key={key}
          className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[12px] text-neutral-800"
        >
          {match[1].slice(1, -1)}
        </code>,
      )
    } else if (match[2] && match[3] && match[4] && isSafeHttpUrl(match[4])) {
      tokens.push(
        <a
          key={key}
          href={match[4]}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-neutral-900 underline decoration-neutral-300 underline-offset-2 hover:decoration-neutral-900"
        >
          {match[3]}
        </a>,
      )
    } else if (match[5] && match[6]) {
      tokens.push(
        <strong key={key} className="font-semibold text-neutral-950">
          {match[6]}
        </strong>,
      )
    } else if (match[7] && match[8]) {
      tokens.push(
        <del key={key} className="text-neutral-400">
          {match[8]}
        </del>,
      )
    } else if (match[9] && match[10]) {
      tokens.push(
        <em key={key} className="italic">
          {match[10]}
        </em>,
      )
    } else {
      tokens.push(match[0])
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex))
  }
  return tokens
}

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push({ type: 'code', language, code: codeLines.join('\n') })
      continue
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      })
      i++
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({ type: 'quote', lines: quoteLines })
      continue
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: { text: string; checked?: boolean }[] = []
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const rawItem = lines[i].trim().replace(/^[-*+]\s+/, '')
        const taskMatch = /^\[([ xX])\]\s+(.*)$/.exec(rawItem)
        if (taskMatch) {
          items.push({
            checked: taskMatch[1].toLowerCase() === 'x',
            text: taskMatch[2],
          })
        } else {
          items.push({ text: rawItem })
        }
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    const paragraphLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i])
      i++
    }
    blocks.push({ type: 'paragraph', lines: paragraphLines })
  }

  return blocks
}

export function MarkdownContent({
  content,
  emptyText = '暂无正文描述。',
}: MarkdownContentProps) {
  const trimmed = content?.trim() ?? ''
  if (!trimmed) {
    return <p className="text-[13px] text-neutral-400">{emptyText}</p>
  }

  const blocks = parseBlocks(trimmed)

  return (
    <div className="space-y-3 text-[13.5px] leading-relaxed text-neutral-800">
      {blocks.map((block, blockIndex) => {
        const key = `block-${blockIndex}`
        switch (block.type) {
          case 'heading': {
            const headingClasses =
              block.level === 1
                ? 'text-[16px] font-semibold text-neutral-950'
                : block.level === 2
                  ? 'text-[15px] font-semibold text-neutral-950'
                  : 'text-[14px] font-semibold text-neutral-900'
            return (
              <p key={key} className={headingClasses}>
                {renderInline(block.text, key)}
              </p>
            )
          }
          case 'code':
            return (
              <pre
                key={key}
                className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-[#FAFAFA] p-3.5 font-mono text-[12px] leading-relaxed text-neutral-800"
              >
                <code>{block.code}</code>
              </pre>
            )
          case 'quote':
            return (
              <blockquote
                key={key}
                className="border-l-2 border-neutral-300 pl-3.5 text-neutral-600"
              >
                {block.lines.map((line, lineIndex) => (
                  <p key={`${key}-${lineIndex}`}>
                    {renderInline(line, `${key}-${lineIndex}`)}
                  </p>
                ))}
              </blockquote>
            )
          case 'ul':
            return (
              <ul key={key} className="space-y-1.5 pl-4">
                {block.items.map((item, itemIndex) => (
                  <li
                    key={`${key}-${itemIndex}`}
                    className={
                      item.checked === undefined
                        ? 'list-disc'
                        : 'list-none -ml-4 flex items-start gap-2'
                    }
                  >
                    {item.checked !== undefined ? (
                      <input
                        type="checkbox"
                        checked={item.checked}
                        readOnly
                        aria-label={item.checked ? '已完成' : '未完成'}
                        className="mt-1 h-3.5 w-3.5 rounded border-neutral-300 accent-neutral-900"
                      />
                    ) : null}
                    <span>
                      {renderInline(item.text, `${key}-${itemIndex}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={key} className="list-decimal space-y-1.5 pl-5">
                {block.items.map((item, itemIndex) => (
                  <li key={`${key}-${itemIndex}`}>
                    {renderInline(item, `${key}-${itemIndex}`)}
                  </li>
                ))}
              </ol>
            )
          case 'hr':
            return <hr key={key} className="border-neutral-200" />
          case 'paragraph':
            return (
              <p key={key} className="whitespace-pre-wrap break-words">
                {block.lines.map((line, lineIndex) => (
                  <span key={`${key}-${lineIndex}`}>
                    {lineIndex > 0 ? '\n' : null}
                    {renderInline(line, `${key}-${lineIndex}`)}
                  </span>
                ))}
              </p>
            )
        }
      })}
    </div>
  )
}
