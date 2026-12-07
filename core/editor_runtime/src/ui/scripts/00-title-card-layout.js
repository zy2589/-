(() => {
  const decorations = {
    "small-card": "upper-left-line",
    "lower-third": "lower-third-line",
    "top-right": "corner-bracket",
    "end-card": "end-card",
    "full-frame": "frame-corners",
    "quote-rail": "quote-rail",
    "chapter-band": "chapter-band",
    "side-tag": "side-tag",
    "serif-center": "serif-center",
    "editorial-card": "editorial-rule",
    "speaker-lower-third": "speaker-lower-third",
    "highlight-band": "highlight-band",
    "open-chapter": "open-chapter",
    "right-callout": "right-callout",
    "top-banner": "top-banner",
    "quote-panel": "quote-panel",
    "split-headline": "split-headline",
    "outline-card": "outline-card",
    "corner-marker": "corner-marker",
    "soft-end-card": "soft-end-card",
  };

  const characterWidth = (character) => {
    if (/\s/u.test(character)) return 0.28;
    if (/[\u2e80-\u9fff\uf900-\ufaff]/u.test(character)) return 1;
    if (/[A-Z0-9]/u.test(character)) return 0.62;
    if (",.;:!?-()[]{}".includes(character)) return 0.32;
    return 0.54;
  };

  // Produce explicit line breaks from one measurement pass. The same breaks
  // are consumed by the DOM preview and FFmpeg, so neither engine can choose
  // different lines for the same card.
  function wrapText(value, maxWidth, fontSize) {
    const source = String(value || "");
    const maxUnits = Math.max(1, Number(maxWidth) / Math.max(1, Number(fontSize)));
    const breaks = [];
    let paragraphStart = 0;
    for (const paragraph of source.split("\n")) {
      let lineUnits = 0;
      let pendingSpaceUnits = 0;
      for (const match of paragraph.matchAll(/\s+|\S+/gu)) {
        const token = match[0];
        const tokenStart = paragraphStart + match.index;
        if (/^\s+$/u.test(token)) {
          if (lineUnits > 0) pendingSpaceUnits += [...token].reduce((sum, char) => sum + characterWidth(char), 0);
          continue;
        }
        const chars = [...token];
        const units = chars.reduce((sum, char) => sum + characterWidth(char), 0);
        if (units <= maxUnits) {
          if (lineUnits > 0 && lineUnits + pendingSpaceUnits + units > maxUnits) {
            breaks.push(tokenStart);
            lineUnits = units;
          } else {
            lineUnits += pendingSpaceUnits + units;
          }
          pendingSpaceUnits = 0;
          continue;
        }
        let offset = 0;
        for (const char of chars) {
          const charUnits = characterWidth(char);
          const spacing = offset === 0 ? pendingSpaceUnits : 0;
          if (lineUnits > 0 && lineUnits + spacing + charUnits > maxUnits) {
            breaks.push(tokenStart + offset);
            lineUnits = charUnits;
          } else {
            lineUnits += spacing + charUnits;
          }
          pendingSpaceUnits = 0;
          offset += char.length;
        }
      }
      paragraphStart += paragraph.length + 1;
    }
    const uniqueBreaks = [...new Set(breaks)].filter((index) => index > 0 && index < source.length).sort((a, b) => a - b);
    let text = source;
    for (const index of uniqueBreaks.slice().reverse()) text = `${text.slice(0, index)}\n${text.slice(index)}`;
    return { text, breaks: uniqueBreaks, lines: Math.max(1, source.split("\n").length + uniqueBreaks.length) };
  }

  // Padding is measured in the thumbnail's 220 x 82 viewBox units. This keeps
  // decorative rules away from the title at every video resolution and gives
  // long copy the same deliberate breathing room as the reference card.
  const decorationPadding = {
    "upper-left-line": 18,
    "corner-bracket": 16,
    "end-card": 18,
    "quote-rail": 18,
    "side-tag": 18,
    "serif-center": 18,
    "editorial-rule": 18,
    "speaker-lower-third": 18,
    "right-callout": 18,
    "open-chapter": 18,
    "quote-panel": 18,
    "split-headline": 18,
    "corner-marker": 16,
    "soft-end-card": 18,
  };

  function resolveTypography({ text, width, padding = 0, paddingY = 0, artUnit = 1, decoration = "", fontSize, lineHeight = 1.2, maxLines = 4 }) {
    const baseSize = Math.max(1, Number(fontSize) || 54);
    const maxTextWidth = Math.max(1, Number(width) - Math.max(0, Number(padding)) * 2);
    const minimumSize = Math.max(14, baseSize * 0.55);
    let effectiveSize = baseSize;
    let layout = wrapText(text, maxTextWidth, effectiveSize);
    if (layout.lines > maxLines) {
      let smallest = wrapText(text, maxTextWidth, minimumSize);
      if (smallest.lines <= maxLines) {
        let low = minimumSize, high = baseSize;
        for (let attempt = 0; attempt < 12; attempt++) {
          const candidate = (low + high) / 2;
          const candidateLayout = wrapText(text, maxTextWidth, candidate);
          if (candidateLayout.lines <= maxLines) {
            low = candidate;
            layout = candidateLayout;
          } else {
            high = candidate;
          }
        }
        effectiveSize = low;
        layout = wrapText(text, maxTextWidth, effectiveSize);
      } else {
        effectiveSize = minimumSize;
        layout = smallest;
      }
    }
    const targetLineHeight = layout.lines > 3 ? 1.32 : layout.lines > 1 ? 1.28 : 1.2;
    const resolvedLineHeight = Math.max(Number(lineHeight) || 1.2, targetLineHeight);
    const safeVerticalPadding = Math.max(Number(paddingY) || 0, (decorationPadding[decoration] || 0) * Math.max(0.5, Number(artUnit) || 1));
    return {
      fontSize: effectiveSize,
      lineHeight: resolvedLineHeight,
      paddingY: safeVerticalPadding,
      lines: layout.lines,
      text: layout.text,
      breaks: layout.breaks,
    };
  }

  globalThis.ClipTitleCardLayout = {
    decorationForPreset: (preset) => decorations[String(preset || "")] || "",
    resolveTypography,
  };
})();
