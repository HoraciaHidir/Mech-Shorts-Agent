import React, {useMemo} from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {TimelineToken} from '../types/episode';

interface DynamicSubtitlesProps {
  tokens: TimelineToken[];
  minWordsPerPage?: number;
  maxWordsPerPage?: number;
  loopTailStartFrame?: number;
}

interface CleanedToken extends TimelineToken {
  cleanDisplay: string;
  rawDisplay: string;
}

export interface SubtitlePage {
  segment_id: string;
  tokens: CleanedToken[];
  start_ms: number;
  end_ms: number;
}

const DANGER_HIGHLIGHT_RE =
  /^(kilitleyen|kilitlenir|kilitler|patlar|kopar|erir|şişirip|parçalıyor|tıkıyor|tıkandı|sıfıra|0|faturası|masrafı|sandık|hasar|arızası|çarpışır|yanar|bozar|dağılır|tuzağı|sertleşiyor|kayış|kayışı|kayıştan)$/i;

const AMBER_HIGHLIGHT_RE =
  /^(PureTech|PureTech'le|PureTech'i|PureTech'te|PureTech'in|DSG|DQ200|DQ250|DQ381|TCe|TSI|TDI|dCi|Multijet|N47|B47|Skyactiv|Skyactiv-G|CVT|EGR|DPF|Torsen|Wankel|Desmodromik|Harmonic|triger|süzgecini|basınç|fren|TL|bar|km|binde|bini|yoruma|yaz|sence|motoru|motor|\d+W-\d+|\d+W|-?\d+°C(?:'[a-zçğıöşü]+)?|\d+(?:[.,]\d+)+(?:'[a-zçğıöşü]+)?|\d+(?:'[a-zçğıöşü]+)?|%\d+.*|-?\d+(?:\.\d+)?:\d+|±?[\d.]+)$/i;

/**
 * Strips unnecessary visual punctuation (semicolons, trailing commas/colons, trailing ellipses, em-dashes, trailing sentence periods)
 * from rendered subtitle text without touching audio synthesis or numeric tokens like 3.33:1 / ±0.01 / 200.000.
 */
export function cleanSubtitleWord(raw: string): string {
  const cleaned = raw
    .replace(/[;…—]+/g, '')
    .replace(/\.{2,}$/g, '')
    .replace(/[,:]+$/g, '')
    .replace(/([^\d])\.+$/g, '$1')
    .trim();
  return cleaned || raw;
}

function estimateWordPx(word: string): number {
  let w = 28; // 56px horizontal span padding + safety
  for (const ch of word) {
    if ('ilİıjtfr.,:;!|\' '.includes(ch)) {
      w += 18;
    } else if ('mwMWÖÜÇŞĞ@%'.includes(ch)) {
      w += 40;
    } else {
      w += 31;
    }
  }
  return w;
}

function isCoupledUnitPair(prev: CleanedToken, next: CleanedToken): boolean {
  const prevCore = prev.rawDisplay.replace(/[,!?;:]/g, '');
  const nextCore = next.cleanDisplay.replace(/[,!?;:.]/g, '');
  return (
    /^(±?-?[\d.,]+|-?\d+(?:\.\d+)?:\d+|%\d+.*)$/.test(prevCore) &&
    /^(Nm|TBR|RPM|mm|cm|bar|°C|devir|devirde|tur|turu|kat|çarpı|yine|oranla)/i.test(nextCore)
  );
}

/**
 * Groups cleaned tokens into balanced 2-3 word blocks per clause/screen-width budget,
 * and enforces an explicit orphan-word prevention pass so no trailing word sits alone.
 */
export function buildBalancedSubtitlePages(
  tokens: TimelineToken[],
  minWords = 2,
  maxWords = 3,
): SubtitlePage[] {
  if (tokens.length === 0) {
    return [];
  }

  const cleanedTokens: CleanedToken[] = tokens.map((tok) => ({
    ...tok,
    rawDisplay: tok.display,
    cleanDisplay: cleanSubtitleWord(tok.display),
  }));

  // 1. Split into clauses by segment_id or strong sentence punctuation (.[!?];)
  //    Never create a standalone 1-word clause if it can stay attached within the same segment.
  const clauses: CleanedToken[][] = [];
  let curClause: CleanedToken[] = [];

  for (let i = 0; i < cleanedTokens.length; i++) {
    const tok = cleanedTokens[i];
    const prev = curClause[curClause.length - 1];
    const segmentChanged = prev && prev.segment_id !== tok.segment_id;
    const prevEndedSentence = prev && /[.!?;]$/.test(prev.rawDisplay);

    if (segmentChanged || (prevEndedSentence && curClause.length >= minWords)) {
      clauses.push(curClause);
      curClause = [];
    }
    curClause.push(tok);
  }
  if (curClause.length > 0) {
    if (
      curClause.length === 1 &&
      clauses.length > 0 &&
      clauses[clauses.length - 1][0].segment_id === curClause[0].segment_id
    ) {
      clauses[clauses.length - 1].push(curClause[0]);
    } else {
      clauses.push(curClause);
    }
  }

  // 2. Partition each clause with Dynamic Programming into balanced 2..3 word blocks
  const pages: SubtitlePage[] = [];
  const MAX_SINGLE_LINE_PX = 860;

  for (const clause of clauses) {
    const n = clause.length;
    if (n <= maxWords && n >= minWords) {
      const estW =
        clause.reduce((acc, t) => acc + estimateWordPx(t.cleanDisplay), 0) +
        Math.max(0, n - 1) * 14;
      if (estW <= MAX_SINGLE_LINE_PX || n === minWords) {
        pages.push({
          segment_id: clause[0].segment_id,
          tokens: clause,
          start_ms: clause[0].start_ms,
          end_ms: clause[n - 1].end_ms,
        });
        continue;
      }
    }

    const dpCost = new Array<number>(n + 1).fill(Infinity);
    const dpNext = new Array<number>(n + 1).fill(n);
    dpCost[n] = 0;

    for (let i = n - 1; i >= 0; i--) {
      const maxLen = Math.min(maxWords, n - i);
      const minLen = n >= minWords ? minWords : 1;

      for (let len = minLen; len <= maxLen; len++) {
        const j = i + len;
        // Never intentionally leave a 1-word tail unless remaining cannot avoid it
        if (n - j === 1 && n >= minWords) {
          continue;
        }
        if (!Number.isFinite(dpCost[j])) {
          continue;
        }

        const slice = clause.slice(i, j);
        const totalPx =
          slice.reduce((acc, t) => acc + estimateWordPx(t.cleanDisplay), 0) +
          Math.max(0, len - 1) * 14;

        let cost = 0;
        // Prefer balanced 3-word blocks, allow 2 or 4 flexibly for screen fit
        if (len === 3) cost += 0;
        else if (len === 2) cost += 8;
        else if (len === 4) cost += 5;
        else cost += 10000;

        // Screen width budget: keep blocks comfortably readable on 1080px vertical frame
        if (totalPx > MAX_SINGLE_LINE_PX) {
          cost += 90 + (totalPx - MAX_SINGLE_LINE_PX) * 1.4;
        } else if (totalPx < 240) {
          cost += (240 - totalPx) * 0.25;
        }

        // Encourage balanced widths around ~540px
        cost += Math.pow((totalPx - 540) / 140, 2) * 4;

        // Natural pause bonus when breaking right after a comma or sentence ending
        const lastRaw = slice[slice.length - 1].rawDisplay;
        if (/[,;.!?]$/.test(lastRaw) && j < n) {
          cost -= 14;
        }

        // Avoid splitting numbers from their engineering units across block edges
        if (j < n && isCoupledUnitPair(clause[j - 1], clause[j])) {
          cost += 5000;
        }

        const candidate = cost + dpCost[j];
        if (candidate < dpCost[i]) {
          dpCost[i] = candidate;
          dpNext[i] = j;
        }
      }
    }

    // Extract optimal blocks (fallback to whole clause if constrained)
    if (!Number.isFinite(dpCost[0])) {
      pages.push({
        segment_id: clause[0].segment_id,
        tokens: clause,
        start_ms: clause[0].start_ms,
        end_ms: clause[n - 1].end_ms,
      });
    } else {
      let cursor = 0;
      while (cursor < n) {
        const nextIdx = dpNext[cursor];
        const slice = clause.slice(cursor, nextIdx);
        pages.push({
          segment_id: slice[0].segment_id,
          tokens: slice,
          start_ms: slice[0].start_ms,
          end_ms: slice[slice.length - 1].end_ms,
        });
        cursor = nextIdx;
      }
    }
  }

  // 3. Explicit Orphan Word Prevention Pass:
  //    If any block still ends up with 1 single word, merge it into the previous block in the same segment.
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].tokens.length === 1) {
      if (i > 0 && pages[i - 1].segment_id === pages[i].segment_id) {
        pages[i - 1].tokens.push(...pages[i].tokens);
        pages[i - 1].end_ms = pages[i].end_ms;
        pages.splice(i, 1);
        i--;
      } else if (i + 1 < pages.length && pages[i + 1].segment_id === pages[i].segment_id) {
        pages[i + 1].tokens.unshift(...pages[i].tokens);
        pages[i + 1].start_ms = pages[i].start_ms;
        pages.splice(i, 1);
        i--;
      }
    }
  }

  // 4. Bridge brief silence gaps smoothly up to next block start (capped at 700ms hold)
  for (let i = 0; i < pages.length - 1; i++) {
    const gap = pages[i + 1].start_ms - pages[i].end_ms;
    pages[i].end_ms = gap <= 700 ? pages[i + 1].start_ms - 15 : pages[i].end_ms + 450;
  }
  if (pages.length > 0) {
    pages[pages.length - 1].end_ms += 260;
  }

  return pages;
}

export const DynamicSubtitles: React.FC<DynamicSubtitlesProps> = ({
  tokens,
  minWordsPerPage = 2,
  maxWordsPerPage = 3,
  loopTailStartFrame,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const pages = useMemo<SubtitlePage[]>(
    () => buildBalancedSubtitlePages(tokens, minWordsPerPage, maxWordsPerPage),
    [tokens, minWordsPerPage, maxWordsPerPage],
  );

  // Softly fade out final subtitle into the 42-frame loop tail so loop boundary matches frame 0 cleanly
  const loopOpacity =
    loopTailStartFrame !== undefined
      ? interpolate(frame, [loopTailStartFrame + 6, loopTailStartFrame + 18], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1;

  if (loopOpacity <= 0.01) {
    return null;
  }

  const activePage = pages.find((p) => currentMs >= p.start_ms - 80 && currentMs <= p.end_ms);
  if (!activePage) {
    return null;
  }

  return (
    <div
      style={{
        position: 'absolute',
        left: 44,
        right: 44,
        top: 1340,
        height: 240,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        opacity: loopOpacity,
      }}
    >
      <div
        style={{
          width: 'fit-content',
          maxWidth: 920,
          backgroundColor: 'rgba(7, 10, 15, 0.94)',
          border: '3px solid rgba(255, 255, 255, 0.18)',
          borderRadius: 24,
          padding: '18px 28px',
          boxShadow: '0 18px 46px rgba(0, 0, 0, 0.85)',
          display: 'inline-flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '10px 14px',
        }}
      >
        {activePage.tokens.map((tok, idx) => {
          const isActive = currentMs >= tok.start_ms - 40 && currentMs <= tok.end_ms + 80;
          const isSpoken = currentMs > tok.end_ms + 80;
          const bareWord = tok.cleanDisplay.replace(/[.,!?;:]/g, '');
          const isDanger = DANGER_HIGHLIGHT_RE.test(bareWord);
          const isAmber = !isDanger && AMBER_HIGHLIGHT_RE.test(bareWord);

          const color = isActive
            ? isDanger
              ? '#FFFFFF'
              : '#070A0F'
            : isDanger
              ? '#FF2A2A'
              : isAmber
                ? '#FFB800'
                : isSpoken
                  ? '#F8FAFC'
                  : '#CBD5E1';

          const bg = isActive
            ? isDanger
              ? '#FF2A2A'
              : isAmber
                ? '#FFB800'
                : '#FFFFFF'
            : 'transparent';

          return (
            <span
              key={`${tok.segment_id}-${idx}-${tok.start_ms}`}
              style={{
                fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
                fontSize: 56,
                fontWeight: 900,
                lineHeight: 1.18,
                whiteSpace: 'nowrap',
                color,
                backgroundColor: bg,
                padding: '4px 12px',
                borderRadius: 12,
                transform: isActive ? 'scale(1.06)' : 'scale(1)',
                boxShadow: isActive
                  ? `0 0 24px ${
                      isDanger
                        ? 'rgba(255,42,42,0.75)'
                        : isAmber
                          ? 'rgba(255,184,0,0.70)'
                          : 'rgba(255,255,255,0.45)'
                    }`
                  : 'none',
                transition: 'none',
              }}
            >
              {tok.cleanDisplay}
            </span>
          );
        })}
      </div>
    </div>
  );
};
