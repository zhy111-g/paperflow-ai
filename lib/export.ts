import type { ComparisonAnalysis, PaperRecord } from "./types";

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp() {
  const date = new Date();
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}

export async function exportExcel(papers: PaperRecord[]) {
  const completed = papers.filter((paper) => paper.analysis);
  if (!completed.length) throw new Error("还没有可导出的分析结果");
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PaperFlow AI";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("文献对比", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 2 }],
  });
  sheet.columns = [
    { header: "原始标题", key: "title", width: 42 },
    { header: "中文标题", key: "titleCN", width: 36 },
    { header: "作者", key: "authors", width: 26 },
    { header: "年份", key: "year", width: 10 },
    { header: "期刊/会议", key: "journal", width: 24 },
    { header: "DOI", key: "doi", width: 22 },
    { header: "研究领域", key: "field", width: 18 },
    { header: "一句话总结", key: "sentence", width: 42 },
    { header: "研究背景", key: "background", width: 46 },
    { header: "研究问题", key: "question", width: 40 },
    { header: "理论基础", key: "theory", width: 36 },
    { header: "研究方法", key: "method", width: 46 },
    { header: "数据与样本", key: "sample", width: 40 },
    { header: "关键结果", key: "results", width: 50 },
    { header: "结论", key: "conclusions", width: 44 },
    { header: "创新点", key: "innovations", width: 44 },
    { header: "局限", key: "limitations", width: 44 },
    { header: "可延伸选题", key: "ideas", width: 48 },
    { header: "通俗总结", key: "summary", width: 56 },
    { header: "口播稿", key: "script", width: 60 },
    { header: "关键词", key: "keywords", width: 28 },
    { header: "证据页码", key: "evidence", width: 46 },
    { header: "置信度", key: "confidence", width: 10 },
    { header: "源文件", key: "file", width: 30 },
  ];
  completed.forEach((paper) => {
    const value = paper.analysis!;
    sheet.addRow({
      title: value.title_original,
      titleCN: value.title_cn,
      authors: value.authors.join("；"),
      year: value.year,
      journal: value.journal,
      doi: value.doi,
      field: value.research_field,
      sentence: value.one_sentence,
      background: value.background,
      question: value.research_question,
      theory: value.theoretical_basis,
      method: value.method,
      sample: value.sample_data,
      results: value.key_results,
      conclusions: value.conclusions,
      innovations: value.innovations,
      limitations: value.limitations,
      ideas: value.research_ideas.join("\n"),
      summary: value.plain_summary,
      script: value.oral_script,
      keywords: value.keywords.join("；"),
      evidence: value.evidence_pages.join("\n"),
      confidence: value.confidence,
      file: paper.fileName,
    });
  });
  const header = sheet.getRow(1);
  header.height = 28;
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0D4435" } };
  header.alignment = { vertical: "middle", horizontal: "center" };
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) row.height = 82;
    row.eachCell((cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = {
        bottom: { style: "hair", color: { argb: "FFD9DDD5" } },
        right: { style: "hair", color: { argb: "FFE6E8E2" } },
      };
    });
  });
  sheet.autoFilter = { from: "A1", to: "X1" };
  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `文献分析_${dateStamp()}.xlsx`,
  );
}

export function exportMarkdown(papers: PaperRecord[], comparison?: ComparisonAnalysis | null) {
  const completed = papers.filter((paper) => paper.analysis);
  if (!completed.length) throw new Error("还没有可导出的分析结果");
  const blocks = completed.map((paper, index) => {
    const value = paper.analysis!;
    return `## ${index + 1}. ${value.title_cn}\n\n**原始标题：** ${value.title_original}\n\n**作者：** ${value.authors.join("、") || "未提及"}\n\n**来源：** ${value.journal}（${value.year}）\n\n**DOI：** ${value.doi}\n\n### 一句话总结\n\n${value.one_sentence}\n\n### 研究背景与问题\n\n${value.background}\n\n${value.research_question}\n\n### 方法与数据\n\n${value.method}\n\n${value.sample_data}\n\n### 关键结果与结论\n\n${value.key_results}\n\n${value.conclusions}\n\n### 创新与局限\n\n${value.innovations}\n\n${value.limitations}\n\n### 可延伸选题\n\n${value.research_ideas.map((item) => `- ${item}`).join("\n")}\n\n### 通俗总结\n\n${value.plain_summary}\n\n### 口播稿\n\n${value.oral_script}\n\n### 证据页码\n\n${value.evidence_pages.map((item) => `- ${item}`).join("\n")}`;
  });
  const comparisonBlock = comparison
    ? `# 跨论文综合比较\n\n${comparison.overview}\n\n## 共同点\n\n${comparison.common_ground.map((item) => `- ${item}`).join("\n")}\n\n## 关键差异\n\n${comparison.key_differences.map((item) => `- ${item}`).join("\n")}\n\n## 研究空白\n\n${comparison.research_gaps.map((item) => `- ${item}`).join("\n")}\n\n## 候选选题\n\n${comparison.candidate_topics.map((item) => `- ${item}`).join("\n")}\n\n---\n\n`
    : "";
  const documentText = `# 文献批量分析报告\n\n> 由 PaperFlow AI 生成。AI 结果仅供研究辅助，请回到原文核验。\n\n${comparisonBlock}${blocks.join("\n\n---\n\n")}`;
  downloadBlob(new Blob([documentText], { type: "text/markdown;charset=utf-8" }), `文献分析_${dateStamp()}.md`);
}
