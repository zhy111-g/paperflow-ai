"use client";

import {
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clipboard,
  FileText,
  KeyRound,
  LoaderCircle,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  analyzePaper,
  checkAPIKey,
  createDefaultConnection,
  generateOralScript,
  getModelLabel,
  getProvider,
  PROVIDERS,
  type AIConnection,
  type ProviderId,
} from "../lib/openrouter";
import { parsePDF } from "../lib/pdf";
import { loadPapers, removePaperRecord, savePaper, savePapers } from "../lib/storage";
import type { AnalysisSnapshot, KeyInfo, PaperRecord } from "../lib/types";

const CONNECTION_SESSION = "paperflow-connection-v3";
const LEGACY_API_KEY_SESSION = "r1-reader-openrouter-key";
const MAX_FILE_SIZE = 20 * 1024 * 1024;

function now() {
  return Date.now();
}

function loadSessionConnection() {
  const fallback = createDefaultConnection();
  if (typeof window === "undefined") return fallback;
  const saved = window.sessionStorage.getItem(CONNECTION_SESSION);
  const legacyKey = window.sessionStorage.getItem(LEGACY_API_KEY_SESSION);
  if (!saved && !legacyKey) return fallback;
  try {
    const value = saved ? JSON.parse(saved) as AIConnection : { ...fallback, apiKey: legacyKey ?? "" };
    return PROVIDERS.some((item) => item.id === value.providerId) ? value : fallback;
  } catch {
    return fallback;
  }
}

function normalizePaper(paper: PaperRecord): PaperRecord {
  const createdAt = paper.createdAt || now();
  const interrupted = paper.status === "parsing" || paper.status === "queued" || paper.status === "analyzing";
  return {
    ...paper,
    createdAt,
    updatedAt: paper.updatedAt || createdAt,
    tags: Array.isArray(paper.tags) ? paper.tags : [],
    favorite: Boolean(paper.favorite),
    readingStatus: paper.readingStatus || "inbox",
    notes: paper.notes || "",
    analysis: paper.analysis ? { ...paper.analysis, integrated_summary: paper.analysis.integrated_summary || paper.analysis.plain_summary } : undefined,
    analysisHistory: Array.isArray(paper.analysisHistory) ? paper.analysisHistory : [],
    status: interrupted ? (paper.extractedText ? "ready" : "error") : paper.status,
    progress: interrupted ? (paper.extractedText ? 100 : 0) : paper.progress,
    stage: interrupted ? (paper.extractedText ? "可继续分析" : "请重新上传") : paper.stage,
    error: interrupted && !paper.extractedText ? "上次 PDF 解析未完成" : paper.error,
  };
}

function paperTitle(paper: PaperRecord) {
  return paper.analysis?.title_cn || paper.analysis?.title_original || paper.fileName.replace(/\.pdf$/i, "");
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "发生未知错误，请重试。";
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function statusMeta(paper: PaperRecord) {
  if (paper.status === "done") return { label: "已完成", tone: "success" };
  if (paper.status === "error") return { label: "需重试", tone: "error" };
  if (paper.status === "ready") return { label: "待分析", tone: "ready" };
  if (paper.status === "parsing") return { label: "读取中", tone: "working" };
  if (paper.status === "queued") return { label: "排队中", tone: "working" };
  return { label: "分析中", tone: "working" };
}

export default function Home() {
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [generatingOralId, setGeneratingOralId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [connection, setConnection] = useState<AIConnection>(loadSessionConnection);
  const [keyStatus, setKeyStatus] = useState<"idle" | "checking" | "valid" | "error">(() => loadSessionConnection().apiKey ? "valid" : "idle");
  const [keyError, setKeyError] = useState("");
  const [keyInfo, setKeyInfo] = useState<KeyInfo | null>(null);
  const [toast, setToast] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selected = papers.find((paper) => paper.id === selectedId) ?? papers[0] ?? null;
  const provider = getProvider(connection.providerId);
  const modelLabel = getModelLabel(connection);
  const waiting = papers.filter((paper) => paper.extractedText && (paper.status === "ready" || paper.status === "error")).length;
  const completed = papers.filter((paper) => paper.analysis).length;
  const canAnalyze = Boolean(connection.apiKey.trim() && connection.model.trim() && connection.baseUrl.trim());
  const orderedPapers = useMemo(() => [...papers].sort((left, right) => right.updatedAt - left.updatedAt), [papers]);

  useEffect(() => {
    let active = true;
    loadPapers()
      .then(async (stored) => {
        if (!active) return;
        const normalized = stored.map(normalizePaper);
        await savePapers(normalized);
        setPapers(normalized);
        setSelectedId(normalized.find((paper) => paper.analysis)?.id ?? normalized[0]?.id ?? null);
        setReady(true);
      })
      .catch((error) => {
        if (active) {
          setToast(`读取历史记录失败：${errorMessage(error)}`);
          setReady(true);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function updateConnection(changes: Partial<AIConnection>) {
    setConnection((current) => ({ ...current, ...changes }));
    setKeyStatus("idle");
    setKeyError("");
    setKeyInfo(null);
  }

  function selectProvider(providerId: ProviderId) {
    setConnection(createDefaultConnection(providerId));
    setKeyStatus("idle");
    setKeyError("");
    setKeyInfo(null);
  }

  async function saveConnection() {
    const value = { ...connection, apiKey: connection.apiKey.trim(), baseUrl: connection.baseUrl.trim(), model: connection.model.trim() };
    if (!value.apiKey || !value.baseUrl || !value.model) return;
    setKeyStatus("checking");
    setKeyError("");
    try {
      const info = await checkAPIKey(value);
      window.sessionStorage.setItem(CONNECTION_SESSION, JSON.stringify(value));
      window.sessionStorage.removeItem(LEGACY_API_KEY_SESSION);
      setConnection(value);
      setKeyInfo(info);
      setKeyStatus("valid");
      setSettingsOpen(false);
      setToast("API 已连接，可以开始分析");
    } catch (error) {
      setKeyStatus("error");
      setKeyError(errorMessage(error));
    }
  }

  function updatePaper(id: string, changes: Partial<PaperRecord>) {
    setPapers((current) => current.map((paper) => {
      if (paper.id !== id) return paper;
      const updated = { ...paper, ...changes, updatedAt: now() };
      void savePaper(updated);
      return updated;
    }));
  }

  async function addFiles(fileList: FileList | File[]) {
    const pdfFiles = Array.from(fileList).filter((file) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    if (!pdfFiles.length) {
      setToast("请选择 PDF 文件");
      return;
    }
    const validFiles = pdfFiles.filter((file) => {
      if (file.size <= MAX_FILE_SIZE) return true;
      setToast(`${file.name} 超过 20 MB，已跳过`);
      return false;
    });
    if (!validFiles.length) return;

    const timestamp = now();
    const records: PaperRecord[] = validFiles.map((file, index) => ({
      id: crypto.randomUUID(),
      fileName: file.name,
      fileSize: file.size,
      pageCount: 0,
      extractedChars: 0,
      extractedText: "",
      truncated: false,
      status: "parsing",
      progress: 2,
      stage: "准备读取 PDF",
      createdAt: timestamp + index,
      updatedAt: timestamp + index,
      tags: [],
      favorite: false,
      readingStatus: "inbox",
      notes: "",
      analysisHistory: [],
    }));

    setPapers((current) => [...records, ...current]);
    setSelectedId(records[0].id);
    await savePapers(records);

    for (let index = 0; index < validFiles.length; index += 1) {
      const file = validFiles[index];
      const record = records[index];
      try {
        const parsed = await parsePDF(file, (progress, stage) => updatePaper(record.id, { progress, stage, status: "parsing" }));
        updatePaper(record.id, { ...parsed, extractedText: parsed.text, status: "ready", progress: 100, stage: "PDF 已读取，等待 AI 分析", error: undefined });
      } catch (error) {
        updatePaper(record.id, { status: "error", progress: 0, stage: "读取失败", error: errorMessage(error) });
      }
    }
    setToast(`${validFiles.length} 篇 PDF 已加入`);
  }

  async function startAnalysis(ids?: string[]) {
    if (!canAnalyze) {
      setSettingsOpen(true);
      setToast("请先连接一个 AI 模型");
      return;
    }
    const targets = papers.filter((paper) => {
      if (ids && !ids.includes(paper.id)) return false;
      return Boolean(paper.extractedText) && (paper.status === "ready" || paper.status === "error" || Boolean(ids && paper.status === "done"));
    });
    if (!targets.length) {
      setToast("没有等待分析的论文");
      return;
    }

    setAnalyzing(true);
    targets.forEach((paper, index) => updatePaper(paper.id, { status: "queued", progress: 100, stage: `等待分析 ${index + 1}/${targets.length}` }));
    for (let index = 0; index < targets.length; index += 1) {
      const paper = targets[index];
      updatePaper(paper.id, { status: "analyzing", stage: `AI 正在分析 ${index + 1}/${targets.length}` });
      try {
        const coreAnalysis = await analyzePaper(connection, paper);
        updatePaper(paper.id, { status: "analyzing", stage: `正在生成短视频口播稿 ${index + 1}/${targets.length}` });
        const oralScript = await generateOralScript(connection, { ...paper, analysis: coreAnalysis });
        const analysis = { ...coreAnalysis, oral_script: oralScript };
        const snapshot: AnalysisSnapshot = { id: crypto.randomUUID(), createdAt: now(), model: `${provider.name} · ${modelLabel}`, analysis };
        const updated: PaperRecord = {
          ...paper,
          status: "done",
          progress: 100,
          stage: "分析完成",
          error: undefined,
          analysis,
          lastModel: snapshot.model,
          analysisHistory: [snapshot, ...paper.analysisHistory].slice(0, 5),
          updatedAt: now(),
        };
        setPapers((current) => current.map((item) => item.id === paper.id ? updated : item));
        await savePaper(updated);
        setSelectedId(paper.id);
      } catch (error) {
        updatePaper(paper.id, { status: "error", stage: "AI 分析失败", error: errorMessage(error) });
      }
    }
    setAnalyzing(false);
  }

  async function regenerateOral(id: string) {
    const paper = papers.find((item) => item.id === id);
    if (!paper?.analysis) return;
    if (!canAnalyze) {
      setSettingsOpen(true);
      setToast("请先连接一个 AI 模型");
      return;
    }
    setGeneratingOralId(id);
    try {
      const oralScript = await generateOralScript(connection, paper);
      const analysis = { ...paper.analysis, oral_script: oralScript };
      const snapshot: AnalysisSnapshot = { id: crypto.randomUUID(), createdAt: now(), model: `${provider.name} · ${modelLabel}`, analysis };
      const updated: PaperRecord = {
        ...paper,
        analysis,
        lastModel: snapshot.model,
        analysisHistory: [snapshot, ...paper.analysisHistory].slice(0, 5),
        updatedAt: now(),
      };
      setPapers((current) => current.map((item) => item.id === id ? updated : item));
      await savePaper(updated);
      setToast("已按固定短视频风格重新生成口播稿");
    } catch (error) {
      setToast(`口播稿生成失败：${errorMessage(error)}`);
    } finally {
      setGeneratingOralId(null);
    }
  }

  async function removePaper(id: string) {
    if (!window.confirm("确定删除这篇论文及其分析结果吗？")) return;
    await removePaperRecord(id);
    setPapers((current) => current.filter((paper) => paper.id !== id));
    if (selectedId === id) setSelectedId(papers.find((paper) => paper.id !== id)?.id ?? null);
    setToast("记录已删除");
  }

  async function copyText(content: string) {
    await navigator.clipboard.writeText(content);
    setToast("已复制到剪贴板");
  }

  if (!ready) return <main className="loading-screen"><LoaderCircle className="spin" /><b>正在恢复文献记录</b></main>;

  return (
    <div className="simple-shell">
      <header className="topbar">
        <button className="brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          <span><FileText size={20} /></span>
          <div><b>PaperFlow</b><small>AI 文献速读</small></div>
        </button>
        <button className={`api-button ${canAnalyze ? "connected" : ""}`} onClick={() => setSettingsOpen(true)}>
          {canAnalyze ? <CheckCircle2 size={16} /> : <KeyRound size={16} />}
          <span>{canAnalyze ? `${provider.name} 已连接` : "设置 API"}</span>
          <ChevronRight size={14} />
        </button>
      </header>

      <main className="simple-main">
        <section className="intro">
          <span className="eyebrow">PDF → 结构化解读 → 口播稿</span>
          <h1>让每一篇论文，都成为听得懂的故事</h1>
          <p>一次可上传多篇 PDF。系统会自动提取基本信息、翻译英文论文标题、整理摘要与研究内容，并生成带爆款标题、表演提示、数据高潮和互动结尾的短视频口播成稿。</p>
          <div className="steps" aria-label="使用步骤">
            <div><i>1</i><span><b>上传 PDF</b><small>支持批量选择</small></span></div>
            <ChevronRight />
            <div><i>2</i><span><b>点击分析</b><small>自动读取全文</small></span></div>
            <ChevronRight />
            <div><i>3</i><span><b>查看结果</b><small>复制摘要与口播稿</small></span></div>
          </div>
        </section>

        <section
          className={`upload-card ${dragging ? "dragging" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(event.dataTransfer.files); }}
        >
          <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }} />
          <span className="upload-icon"><UploadCloud size={27} /></span>
          <div><h2>拖入论文 PDF</h2><p>也可以点击右侧按钮选择文件 · 单篇不超过 20 MB · 暂不支持扫描版 PDF</p></div>
          <button className="primary-button" onClick={() => fileInputRef.current?.click()}><UploadCloud size={16} />选择 PDF</button>
        </section>

        {papers.length === 0 ? (
          <section className="empty-guide">
            <Sparkles size={27} />
            <h2>从第一篇论文开始</h2>
            <p>先设置 API，然后上传 PDF。文件只在浏览器中读取，分析记录会自动保存在当前设备。</p>
            {!canAnalyze && <button className="secondary-button" onClick={() => setSettingsOpen(true)}><KeyRound size={15} />设置 API</button>}
          </section>
        ) : (
          <section className="workspace">
            <aside className="paper-list-card">
              <div className="list-heading">
                <div><span>文献记录</span><h2>{papers.length} 篇论文</h2></div>
                <button className="icon-button" title="继续添加 PDF" onClick={() => fileInputRef.current?.click()}><UploadCloud size={17} /></button>
              </div>
              <div className="paper-list">
                {orderedPapers.map((paper) => {
                  const meta = statusMeta(paper);
                  return (
                    <button key={paper.id} className={`paper-item ${paper.id === selected?.id ? "active" : ""}`} onClick={() => setSelectedId(paper.id)}>
                      <span className="file-badge"><FileText size={17} /></span>
                      <span className="paper-item-copy">
                        <b>{paperTitle(paper)}</b>
                        <small>{paper.analysis ? `${paper.analysis.journal} · ${paper.analysis.year}` : `${formatSize(paper.fileSize)}${paper.pageCount ? ` · ${paper.pageCount} 页` : ""}`}</small>
                        {(paper.status === "parsing" || paper.status === "analyzing" || paper.status === "queued") && <span className="mini-progress"><i style={{ width: `${paper.status === "analyzing" || paper.status === "queued" ? 100 : paper.progress}%` }} /></span>}
                      </span>
                      <em className={`status ${meta.tone}`}>{meta.label}</em>
                    </button>
                  );
                })}
              </div>
              <div className="list-footer">
                <div><b>{completed}</b><span>已完成</span><b>{waiting}</b><span>待分析</span></div>
                <button className="primary-button analyze-all" disabled={analyzing || waiting === 0} onClick={() => void startAnalysis()}>
                  {analyzing ? <LoaderCircle className="spin" size={17} /> : <Play size={17} />}
                  {analyzing ? "正在依次分析" : waiting ? `分析全部（${waiting}）` : "全部完成"}
                </button>
                {!canAnalyze && <button className="text-button" onClick={() => setSettingsOpen(true)}>分析前请先设置 API</button>}
              </div>
            </aside>

            <section className="result-card">
              {selected && <PaperResult paper={selected} analyzing={analyzing} generatingOral={generatingOralId === selected.id} onAnalyze={() => void startAnalysis([selected.id])} onRegenerateOral={() => void regenerateOral(selected.id)} onDelete={() => void removePaper(selected.id)} onCopy={copyText} />}
            </section>
          </section>
        )}
      </main>

      {settingsOpen && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="API 设置">
          <button className="modal-scrim" aria-label="关闭设置" onClick={() => setSettingsOpen(false)} />
          <section className="settings-modal">
            <div className="modal-heading"><div><span>只需设置一次</span><h2>连接 AI 模型</h2></div><button className="icon-button" onClick={() => setSettingsOpen(false)}><X size={18} /></button></div>
            <p className="privacy-note"><KeyRound size={15} />API Key 只保存在当前浏览器会话，不会写入网页源码或分析记录。</p>
            <label className="field-label">API 服务商</label>
            <div className="provider-grid">
              {PROVIDERS.map((item) => <button key={item.id} className={connection.providerId === item.id ? "selected" : ""} onClick={() => selectProvider(item.id)}><b>{item.name}</b><small>{item.description}</small>{connection.providerId === item.id && <Check size={15} />}</button>)}
            </div>
            <label className="field-label" htmlFor="model">模型</label>
            {provider.models.length ? (
              <select id="model" className="form-control" value={connection.model} onChange={(event) => updateConnection({ model: event.target.value })}>
                {provider.models.map((model) => <option key={model.value} value={model.value}>{model.label}{model.free ? " · 免费入口" : ""}</option>)}
              </select>
            ) : <input id="model" className="form-control" value={connection.model} onChange={(event) => updateConnection({ model: event.target.value })} placeholder="例如：gpt-4.1-mini" />}
            <label className="field-label" htmlFor="base-url">Base URL</label>
            <input id="base-url" className="form-control" value={connection.baseUrl} onChange={(event) => updateConnection({ baseUrl: event.target.value })} />
            <label className="field-label" htmlFor="api-key">API Key</label>
            <div className="key-field"><input id="api-key" type={showKey ? "text" : "password"} value={connection.apiKey} onChange={(event) => updateConnection({ apiKey: event.target.value })} placeholder={provider.keyPlaceholder} /><button onClick={() => setShowKey((value) => !value)}>{showKey ? "隐藏" : "显示"}</button></div>
            {provider.keyUrl && <a className="key-link" href={provider.keyUrl} target="_blank" rel="noreferrer">前往 {provider.name} 获取 API Key <ChevronRight size={13} /></a>}
            {keyStatus === "error" && <p className="form-message error"><CircleAlert size={15} />{keyError}</p>}
            {keyStatus === "valid" && <p className="form-message success"><CheckCircle2 size={15} />{keyInfo?.label || `${provider.name} · ${modelLabel}`} 可用</p>}
            <button className="primary-button save-api" disabled={!connection.apiKey.trim() || !connection.model.trim() || !connection.baseUrl.trim() || keyStatus === "checking"} onClick={() => void saveConnection()}>
              {keyStatus === "checking" ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}{keyStatus === "checking" ? "正在验证连接" : "验证并保存"}
            </button>
          </section>
        </div>
      )}

      {toast && <div className="toast"><CheckCircle2 size={16} />{toast}</div>}
    </div>
  );
}

function PaperResult({ paper, analyzing, generatingOral, onAnalyze, onRegenerateOral, onDelete, onCopy }: { paper: PaperRecord; analyzing: boolean; generatingOral: boolean; onAnalyze: () => void; onRegenerateOral: () => void; onDelete: () => void; onCopy: (content: string) => void }) {
  const value = paper.analysis;
  const working = paper.status === "parsing" || paper.status === "analyzing" || paper.status === "queued";
  if (!value) {
    return (
      <div className="result-placeholder">
        {working ? <LoaderCircle className="spin" size={32} /> : paper.status === "error" ? <CircleAlert size={32} /> : <Sparkles size={32} />}
        <h2>{working ? paper.stage : paper.status === "error" ? "这篇论文需要重试" : "PDF 已读取，可以开始分析"}</h2>
        <p>{paper.error || (paper.status === "parsing" ? `读取进度 ${paper.progress}%` : "AI 将生成摘要、研究背景、方法、结果、结论和口播稿。")}</p>
        {!working && paper.extractedText && <button className="primary-button" disabled={analyzing} onClick={onAnalyze}>{paper.status === "error" ? <RotateCcw size={16} /> : <Play size={16} />}{paper.status === "error" ? "重新分析" : "分析这篇论文"}</button>}
        {!working && !paper.extractedText && <p className="subtle">请删除该记录后重新上传原 PDF。</p>}
        <button className="delete-link" onClick={onDelete}><Trash2 size={14} />删除记录</button>
      </div>
    );
  }
  return (
    <article className="paper-result">
      <header className="result-header">
        <div><span className="eyebrow">分析结果</span><h2>{value.title_cn}</h2><p>{value.title_original}</p></div>
        <div className="result-actions"><button className="secondary-button" disabled={analyzing} onClick={onAnalyze}><RotateCcw size={14} />重新分析</button><button className="icon-button danger" title="删除记录" onClick={onDelete}><Trash2 size={16} /></button></div>
      </header>
      <section className="basic-info-block">
        <div><span>期刊名称</span><b>{value.journal}</b></div>
        <div><span>原文标题</span><b>{value.title_original}</b></div>
        <div className="translated-title"><span>中文标题（自动翻译）</span><b>{value.title_cn}</b></div>
        <div><span>作者</span><b>{value.authors.join("、") || "未提及"}</b></div>
        <div><span>发表时间</span><b>{value.year}</b></div>
        <div><span>关键词</span><p>{value.keywords.map((keyword) => <em key={keyword}>{keyword}</em>)}</p></div>
      </section>
      <section className="summary-block">
        <div className="section-title"><Sparkles size={18} /><div><span>约 200 字</span><h3>论文摘要</h3></div><button onClick={() => void onCopy(value.plain_summary)}><Clipboard size={14} />复制</button></div>
        <p>{value.plain_summary}</p>
      </section>
      <div className="analysis-sections">
        <ResultSection number="01" title="研究背景" content={value.background} />
        <ResultSection number="02" title="研究内容" content={`${value.research_question}\n\n理论基础：${value.theoretical_basis}`} />
        <ResultSection number="03" title="研究方法" content={`${value.method}\n\n数据与样本：${value.sample_data}`} />
        <ResultSection number="04" title="实验结果与分析" content={value.key_results} />
      </div>
      <section className="integrated-block">
        <div className="section-title"><CheckCircle2 size={18} /><div><span>汇总前述分析</span><h3>综合总结</h3></div><button onClick={() => void onCopy(value.integrated_summary)}><Clipboard size={14} />复制</button></div>
        <p>{value.integrated_summary}</p>
      </section>
      <section className="oral-block">
        <div className="section-title"><Volume2 size={19} /><div><span>爆款标题 · 四段表演 · 数据高潮 · 背景音效</span><h3>短视频口播脚本</h3></div><div className="oral-actions"><button disabled={generatingOral} onClick={onRegenerateOral}>{generatingOral ? <LoaderCircle className="spin" size={14} /> : <RotateCcw size={14} />}{generatingOral ? "生成中" : "按固定风格重写"}</button><button onClick={() => void onCopy(value.oral_script)}><Clipboard size={14} />复制口播稿</button></div></div>
        <p>{value.oral_script}</p>
      </section>
    </article>
  );
}

function ResultSection({ number, title, content }: { number: string; title: string; content: string }) {
  return <section><span>{number}</span><h3>{title}</h3><p>{content}</p></section>;
}
