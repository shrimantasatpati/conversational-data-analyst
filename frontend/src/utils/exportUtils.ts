export function rowsToCsv(
  columns: string[],
  rows: Array<Record<string, string | number | null>>
): string {
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = val === null || val === undefined ? "" : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = columns.map(escapeCell).join(",");
  const lines = rows.map((row) => columns.map((col) => escapeCell(row[col])).join(","));
  return [header, ...lines].join("\n");
}

export function rowsToMarkdown(
  columns: string[],
  rows: Array<Record<string, string | number | null>>
): string {
  if (columns.length === 0) return "";

  const escapeMdCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return "—";
    return String(val).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  };

  const header = `| ${columns.map(escapeMdCell).join(" | ")} |`;
  const separator = `| ${columns.map(() => "---").join(" | ")} |`;
  const body = rows.map(
    (row) => `| ${columns.map((col) => escapeMdCell(row[col])).join(" | ")} |`
  );

  return [header, separator, ...body].join("\n");
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function copyChartAsPng(
  containerEl: HTMLElement | null,
  backgroundColor = "#0f172a"
): Promise<boolean> {
  if (!containerEl) return false;
  const svg = containerEl.querySelector("svg.recharts-surface");
  if (!svg) return false;

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svg);
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = new Image();
    const rect = svg.getBoundingClientRect();
    const width = Math.max(600, Math.round(rect.width * 2));
    const height = Math.max(360, Math.round(rect.height * 2));

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to rasterize SVG"));
      img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/png")
    );

    if (pngBlob && "ClipboardItem" in window) {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
      return true;
    }

    // Fallback: download PNG if ClipboardItem image copy is unsupported
    if (pngBlob) {
      const dlUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = "banking-chart.png";
      a.click();
      URL.revokeObjectURL(dlUrl);
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}
