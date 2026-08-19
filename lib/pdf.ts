const MAX_TEXT_CHARS = 150_000;

let pdfEnginePromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPDFEngine() {
  if (!pdfEnginePromise) {
    pdfEnginePromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([pdfjs, workerModule]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjs;
    });
  }
  return pdfEnginePromise;
}

export type ParsedPDF = {
  text: string;
  pageCount: number;
  extractedChars: number;
  truncated: boolean;
};

function normalizePageText(text: string) {
  return text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function balancedSample(text: string, limit = MAX_TEXT_CHARS) {
  if (text.length <= limit) return { text, truncated: false };
  const head = Math.floor(limit * 0.46);
  const middle = Math.floor(limit * 0.2);
  const tail = limit - head - middle;
  const middleStart = Math.max(head, Math.floor(text.length / 2 - middle / 2));
  return {
    text: [
      text.slice(0, head),
      "\n\n[文献过长：以下为论文中段抽样]\n\n",
      text.slice(middleStart, middleStart + middle),
      "\n\n[文献过长：以下为论文末段]\n\n",
      text.slice(-tail),
    ].join(""),
    truncated: true,
  };
}

export async function parsePDF(
  file: File,
  onProgress?: (progress: number, stage: string) => void,
): Promise<ParsedPDF> {
  const pdfjs = await loadPDFEngine();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: bytes });
  const document = await loadingTask.promise;
  const pageCount = document.numPages;
  const pages: string[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const parts = content.items.map((item) => {
        if (!("str" in item)) return "";
        return `${item.str}${"hasEOL" in item && item.hasEOL ? "\n" : " "}`;
      });
      const pageText = normalizePageText(parts.join(""));
      if (pageText) pages.push(`[第 ${pageNumber} 页]\n${pageText}`);
      onProgress?.(
        Math.max(5, Math.round((pageNumber / pageCount) * 100)),
        `正在解析第 ${pageNumber}/${pageCount} 页`,
      );
      page.cleanup();
    }
  } finally {
    await document.destroy();
  }

  const fullText = pages.join("\n\n");
  if (fullText.replace(/\[第 \d+ 页\]/g, "").trim().length < 200) {
    throw new Error("没有提取到足够文字。这可能是扫描版 PDF；当前免费网页模式暂不包含 OCR，请换用带文字层的 PDF。");
  }

  const sample = balancedSample(fullText);
  return {
    text: sample.text,
    pageCount,
    extractedChars: fullText.length,
    truncated: sample.truncated,
  };
}
