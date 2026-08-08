export type DiffType = 'equal' | 'add' | 'remove';
export interface DiffEdit {
  type: DiffType;
  text: string;
}

export function diffLines(oldText: string, newText: string): DiffEdit[] {
  const oldLines = oldText === '' ? [] : oldText.split(/\r?\n/);
  const newLines = newText === '' ? [] : newText.split(/\r?\n/);
  const n = oldLines.length;
  const m = newLines.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = oldLines[i] === newLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const edits: DiffEdit[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      edits.push({ type: 'equal', text: oldLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      edits.push({ type: 'remove', text: oldLines[i] });
      i++;
    } else {
      edits.push({ type: 'add', text: newLines[j] });
      j++;
    }
  }
  while (i < n) { edits.push({ type: 'remove', text: oldLines[i] }); i++; }
  while (j < m) { edits.push({ type: 'add', text: newLines[j] }); j++; }
  return edits;
}

export function formatDiff(oldText: string, newText: string): string {
  const edits = diffLines(oldText, newText);
  const out: string[] = [];
  for (const e of edits) {
    const prefix = e.type === 'add' ? '+' : e.type === 'remove' ? '-' : ' ';
    out.push(`${prefix}${e.text}`);
  }
  return out.join('\n');
}