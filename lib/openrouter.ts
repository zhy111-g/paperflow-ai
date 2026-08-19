import type {
  ComparisonAnalysis,
  KeyInfo,
  PaperAnalysis,
  PaperRecord,
} from "./types";

export const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1";
export const DEFAULT_MODEL = "deepseek/deepseek-r1-0528:free";

export type ProviderId = "openrouter" | "deepseek" | "siliconflow" | "custom";

export type AIConnection = {
  providerId: ProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
};

export type ProviderDefinition = {
  id: ProviderId;
  name: string;
  description: string;
  baseUrl: string;
  keyPlaceholder: string;
  keyUrl: string;
  docsUrl: string;
  models: Array<{ value: string; label: string; note: string; free?: boolean }>;
};

export const PROVIDERS: ProviderDefinition[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    description: "最适合网页直连，含免费入口",
    baseUrl: OPENROUTER_ENDPOINT,
    keyPlaceholder: "sk-or-v1-...",
    keyUrl: "https://openrouter.ai/keys",
    docsUrl: "https://openrouter.ai/docs/quickstart",
    models: [
      {
        value: DEFAULT_MODEL,
        label: "DeepSeek R1 0528 · Free",
        note: "免费推理模型入口，繁忙时可能限流",
        free: true,
      },
      {
        value: "openrouter/free",
        label: "OpenRouter Free Router",
        note: "自动选择当前可用的免费模型",
        free: true,
      },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek 官方",
    description: "官方最新模型，按实际用量计费",
    baseUrl: "https://api.deepseek.com",
    keyPlaceholder: "sk-...",
    keyUrl: "https://platform.deepseek.com/api_keys",
    docsUrl: "https://api-docs.deepseek.com/",
    models: [
      { value: "deepseek-v4-flash", label: "DeepSeek V4 Flash", note: "速度优先，默认开启思考模式" },
      { value: "deepseek-v4-pro", label: "DeepSeek V4 Pro", note: "质量优先，默认开启思考模式" },
    ],
  },
  {
    id: "siliconflow",
    name: "硅基流动",
    description: "国内常用 OpenAI 兼容平台",
    baseUrl: "https://api.siliconflow.cn/v1",
    keyPlaceholder: "sk-...",
    keyUrl: "https://cloud.siliconflow.cn/account/ak",
    docsUrl: "https://docs.siliconflow.cn/cn/api-reference/chat-completions/chat-completions",
    models: [
      { value: "deepseek-ai/DeepSeek-R1", label: "DeepSeek R1", note: "适合复杂推理与长文分析" },
      { value: "Pro/deepseek-ai/DeepSeek-R1", label: "DeepSeek R1 · Pro", note: "更稳定的 Pro 服务入口" },
      { value: "deepseek-ai/DeepSeek-V4-Flash", label: "DeepSeek V4 Flash", note: "当前新一代思考模型" },
    ],
  },
  {
    id: "custom",
    name: "自定义接口",
    description: "任意 OpenAI Chat Completions 兼容服务",
    baseUrl: "https://api.openai.com/v1",
    keyPlaceholder: "输入该服务商的 API Key",
    keyUrl: "",
    docsUrl: "",
    models: [],
  },
];

export function getProvider(providerId: ProviderId) {
  return PROVIDERS.find((provider) => provider.id === providerId) ?? PROVIDERS[0];
}

export function createDefaultConnection(providerId: ProviderId = "openrouter"): AIConnection {
  const provider = getProvider(providerId);
  return {
    providerId,
    apiKey: "",
    baseUrl: provider.baseUrl,
    model: provider.models[0]?.value ?? "",
  };
}

export function getModelLabel(connection: AIConnection) {
  const provider = getProvider(connection.providerId);
  return provider.models.find((model) => model.value === connection.model)?.label || connection.model || "未选择模型";
}

type ChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
      reasoning?: string;
    };
  }>;
  error?: { message?: string; code?: number; metadata?: { error_type?: string } };
};

const analysisShape = `{
  "title_original": "论文原始标题",
  "title_cn": "将论文原始标题准确翻译成自然、规范的中文学术标题；如果原标题已经是中文则保持原意并规范表述",
  "authors": ["作者"],
  "year": "年份；无法确认填未提及",
  "journal": "期刊或会议；无法确认填未提及",
  "doi": "DOI；无法确认填未提及",
  "keywords": ["3-8个关键词"],
  "research_field": "研究领域",
  "one_sentence": "一句话说明这篇论文做了什么、发现了什么",
  "background": "研究背景与问题来源",
  "research_question": "核心研究问题或假设",
  "theoretical_basis": "理论基础或分析框架",
  "method": "研究设计、实验/分析方法与关键步骤",
  "sample_data": "数据来源、样本、时间范围及规模",
  "key_results": "关键结果，保留重要数值与方向",
  "conclusions": "作者结论及适用边界",
  "innovations": "相对既有研究的创新点",
  "limitations": "论文明确承认的局限与可推断风险（区分二者）",
  "research_ideas": ["基于本文可继续研究的3-5个选题方向"],
  "plain_summary": "面向非专业读者的180-260字中文摘要，覆盖问题、方法、结果和结论",
  "integrated_summary": "综合研究背景、研究问题、方法、数据、实验结果与结论形成的完整总结，不遗漏关键数值，并明确研究价值",
  "oral_script": "留空字符串；口播稿将在综合总结完成后单独生成",
  "evidence_pages": ["支持核心判断的页码与简短证据，如：第5页：……"],
  "missing_information": ["原文中无法确认但值得注意的信息"],
  "confidence": "高/中/低"
}`;

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function humanError(status: number, message: string) {
  if (status === 401) return "API Key 无效或已被停用，请重新检查。";
  if (status === 402) return "账户余额不足或状态异常，请检查服务商控制台。";
  if (status === 403) return "当前 API Key 没有调用该模型的权限。";
  if (status === 429) return "已达到当前服务商的调用频率或当日限额，请稍后再试。";
  if (status === 404) return "接口或模型不存在，请检查模型名称和 Base URL。";
  if (status >= 500) return "模型服务当前繁忙，请稍后重试。";
  return message || `模型请求失败（${status}）`;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeout = 180_000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("模型响应超时，请稍后重试或减少一次分析的论文数量。");
    }
    if (error instanceof TypeError) {
      throw new Error("浏览器无法连接该接口。可能是网络或跨域限制；可改用 OpenRouter，或为自定义接口配置允许浏览器访问的代理。");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function normalizedBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
}

function requestHeaders(connection: AIConnection) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${connection.apiKey}`,
    "Content-Type": "application/json",
  };
  if (connection.providerId === "openrouter") {
    headers["HTTP-Referer"] = window.location.origin;
    headers["X-OpenRouter-Title"] = "PaperFlow AI";
  }
  return headers;
}

function requestBody(connection: AIConnection, messages: Array<{ role: string; content: string }>, maxTokens = 12_000) {
  const body: Record<string, unknown> = {
    model: connection.model,
    messages,
    temperature: 0.15,
    max_tokens: maxTokens,
  };
  if (connection.providerId === "deepseek") {
    body.thinking = { type: "enabled" };
    body.reasoning_effort = "high";
  }
  if (connection.providerId === "siliconflow" && /V4-Flash/i.test(connection.model)) {
    body.enable_thinking = true;
    body.reasoning_effort = "high";
  }
  return body;
}

async function requestJSON(connection: AIConnection, messages: Array<{ role: string; content: string }>) {
  let lastError: Error | null = null;
  const endpoint = `${normalizedBaseUrl(connection.baseUrl)}/chat/completions`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: requestHeaders(connection),
      body: JSON.stringify(requestBody(connection, messages)),
    });
    const payload = (await response.json().catch(() => ({}))) as ChatResponse;
    if (response.ok) {
      const raw = payload.choices?.[0]?.message?.content;
      const content = Array.isArray(raw)
        ? raw.map((part) => part.text ?? "").join("")
        : raw ?? "";
      if (!content.trim()) throw new Error("模型没有返回最终内容，请重试。 ");
      return content;
    }
    lastError = new Error(humanError(response.status, payload.error?.message ?? ""));
    const retryAfter = Number(response.headers.get("Retry-After"));
    const retryable = response.status === 429 || response.status === 502 || response.status === 503;
    if (attempt === 0 && retryable && (!Number.isFinite(retryAfter) || retryAfter <= 6)) {
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2200);
      continue;
    }
    throw lastError;
  }
  throw lastError ?? new Error("模型请求失败");
}

function extractJSONObject(raw: string) {
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  if (start < 0) throw new Error("模型返回内容中没有找到 JSON 结果，请重试。");
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < cleaned.length; index += 1) {
    const character = cleaned[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === "{") depth += 1;
    else if (character === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(cleaned.slice(start, index + 1)) as Record<string, unknown>;
    }
  }
  throw new Error("模型返回的 JSON 不完整，请重试。");
}

function asString(value: unknown, fallback = "未提及"): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map((item) => asString(item, "")).filter(Boolean).join("；") || fallback;
  return fallback;
}

function asArray(value: unknown) {
  if (Array.isArray(value)) return value.map((item) => asString(item, "")).filter(Boolean);
  if (typeof value === "string" && value.trim()) {
    return value.split(/\n|；|;|(?<=。)\s*/).map((item) => item.replace(/^[-•\d.、\s]+/, "").trim()).filter(Boolean);
  }
  return [];
}

function normalizeAnalysis(value: Record<string, unknown>): PaperAnalysis {
  return {
    title_original: asString(value.title_original),
    title_cn: asString(value.title_cn),
    authors: asArray(value.authors),
    year: asString(value.year),
    journal: asString(value.journal),
    doi: asString(value.doi),
    keywords: asArray(value.keywords),
    research_field: asString(value.research_field),
    one_sentence: asString(value.one_sentence),
    background: asString(value.background),
    research_question: asString(value.research_question),
    theoretical_basis: asString(value.theoretical_basis),
    method: asString(value.method),
    sample_data: asString(value.sample_data),
    key_results: asString(value.key_results),
    conclusions: asString(value.conclusions),
    innovations: asString(value.innovations),
    limitations: asString(value.limitations),
    research_ideas: asArray(value.research_ideas),
    plain_summary: asString(value.plain_summary),
    integrated_summary: asString(value.integrated_summary, asString(value.plain_summary)),
    oral_script: asString(value.oral_script),
    evidence_pages: asArray(value.evidence_pages),
    missing_information: asArray(value.missing_information),
    confidence: asString(value.confidence, "中"),
  };
}

export async function checkAPIKey(connection: AIConnection): Promise<KeyInfo> {
  if (!connection.apiKey.trim()) throw new Error("请填写 API Key。");
  if (!connection.model.trim()) throw new Error("请填写或选择模型名称。");
  if (!connection.baseUrl.trim()) throw new Error("请填写 Base URL。");
  const endpoint = connection.providerId === "openrouter"
    ? `${normalizedBaseUrl(connection.baseUrl)}/key`
    : `${normalizedBaseUrl(connection.baseUrl)}/models`;
  const response = await fetchWithTimeout(endpoint, {
    headers: { Authorization: `Bearer ${connection.apiKey}` },
  }, 20_000);
  const payload = (await response.json().catch(() => ({}))) as { data?: KeyInfo | Array<{ id?: string }>; error?: { message?: string } };
  if (!response.ok) throw new Error(humanError(response.status, payload.error?.message ?? ""));
  if (connection.providerId === "openrouter" && payload.data && !Array.isArray(payload.data)) return payload.data;
  return { label: `${getProvider(connection.providerId).name} · ${getModelLabel(connection)}` };
}

export async function analyzePaper(connection: AIConnection, paper: PaperRecord): Promise<PaperAnalysis> {
  const truncationNote = paper.truncated
    ? "注意：文献非常长，输入内容包含开头、中段与结尾抽样；请降低置信度，并在 missing_information 中说明可能遗漏的部分。"
    : "已提供论文的完整可提取文字。";
  const system = `你是一位严谨的学术文献分析专家。仅依据用户提供的论文正文进行判断，禁止凭常识补写作者、年份、数据、结论或数值。无法从正文确认的内容必须写“未提及”。区分作者明确陈述与分析者推断。输出语言为简体中文（论文原始标题、人名、期刊名和 DOI 保留原文）。只返回一个合法 JSON 对象，不要 Markdown，不要解释。JSON 结构必须完全覆盖以下字段：\n${analysisShape}`;
  const user = `文件名：${paper.fileName}\n页数：${paper.pageCount}\n${truncationNote}\n\n请完整分析以下论文，并让 evidence_pages 尽量引用输入中的页码标记：\n\n${paper.extractedText}`;
  const raw = await requestJSON(connection, [
    { role: "system", content: system },
    { role: "user", content: user },
  ]);
  return normalizeAnalysis(extractJSONObject(raw));
}

export async function generateOralScript(connection: AIConnection, paper: PaperRecord): Promise<string> {
  if (!paper.analysis) throw new Error("请先完成论文分析。 ");
  const value = paper.analysis;
  const summary = {
    title: value.title_cn,
    originalTitle: value.title_original,
    authors: value.authors,
    journal: value.journal,
    oneSentence: value.one_sentence,
    background: value.background,
    question: value.research_question,
    method: value.method,
    sample: value.sample_data,
    results: value.key_results,
    conclusions: value.conclusions,
    innovations: value.innovations,
    limitations: value.limitations,
    summary: value.integrated_summary || value.plain_summary,
  };
  const raw = await requestJSON(connection, [
    {
      role: "system",
      content: `你是一位擅长“爆款AI黑科技”风格的中文短视频口播编剧。你只使用一种固定成稿风格：爆款标题、分段表演提示、夸张语气、密集短句、网络化比喻、数据高潮、评论互动和背景音效。

所有事实必须来自用户提供的总结。允许使用“炸裂”“离谱”“搞出大事”“谁懂啊”等情绪化表达，也允许用约会、打工、游戏、生活用品等作幽默类比；但夸张只能体现在修辞、节奏和表演上，绝不能改变研究事实的强度。不得补充总结中没有的机构、人物、数字、提升幅度、因果关系、应用现状、开源计划或未来承诺。原文没有写“首次”“证明”“颠覆”“必然”“100%”时，不得擅自使用这些确定性结论。

只输出一版完整成稿，不提供其他风格、备选版本或创作说明。`,
    },
    {
      role: "user",
      content: `参考[总结·输出结果]，输出一个解读这篇论文的口播脚本。要符合短视频口播文案的风格，在开头吸引用户注意力，风格轻松幽默，结尾引导互动。

必须严格按照下面的格式输出，栏目和顺序一个都不能少：

【一句爆款标题！】

开头（夸张语气+一个具体动作）：
"口播内容"

中间（语速加快+一个具体表情或动作）：
"口播内容"

高潮（展示关键数据或核心发现的动作）：
"口播内容"

结尾（贴近镜头或眨眼等动作）：
"口播内容"

（背景音效：根据论文主题给出一组简短音效设计）

写作要求：
1. 标题采用“爆款AI黑科技”式表达，有感叹号、有悬念、有研究对象，但不能加入总结中没有的机构、数字或成果。
2. 开头直接使用“家人们！谁懂啊！”“你敢信吗？”“离谱！”等高情绪钩子之一，并在前3句抛出论文最有反差感的真实事实。不要从“今天我们来聊一篇论文”开始。
3. 中间快速解释传统痛点和论文方案，使用生活化比喻、反问和适度网络梗。若总结中存在2-3个清晰技术点，用❶❷❸列出；不足时宁可减少，也不能编造凑数。
4. 高潮集中展示论文中最亮眼的真实数据、实验结果或核心发现。只有总结明确提供的数字才能出现；没有数字时就突出定性发现，不得自行生成数据。
5. 结尾必须先问一个脑洞大、容易回答的问题，再自然加入“评论区告诉我”“点赞收藏”等互动话术。不得承诺下一期会提供总结中不存在的教程、资源或福利。
6. 每一段都要像真人对镜头说话：短句密集，情绪饱满，允许“～”“！”和幽默类比；不要写成论文摘要、新闻通稿或课堂讲义。
7. 总长度控制在约450-700个中文字符。保留双引号、栏目名、括号动作和背景音效；不要Markdown链接，不要补充格式之外的说明。

总结·输出结果：
${JSON.stringify(summary)}`,
    },
  ]);
  return raw
    .replace(/```(?:text|markdown)?/gi, "")
    .replace(/```/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function comparePapers(connection: AIConnection, papers: PaperRecord[]): Promise<ComparisonAnalysis> {
  const data = papers
    .filter((paper) => paper.analysis)
    .map((paper) => ({
      title: paper.analysis?.title_original,
      question: paper.analysis?.research_question,
      method: paper.analysis?.method,
      data: paper.analysis?.sample_data,
      results: paper.analysis?.key_results,
      innovations: paper.analysis?.innovations,
      limitations: paper.analysis?.limitations,
    }));
  const raw = await requestJSON(connection, [
    {
      role: "system",
      content: "你是系统综述助理。只比较用户提供的结构化论文分析，不补充外部事实。只返回合法 JSON。",
    },
    {
      role: "user",
      content: `比较以下论文，输出：overview（300字内综合综述）、common_ground（共同点数组）、key_differences（关键差异数组）、research_gaps（研究空白数组）、candidate_topics（可行选题数组）。\n\n${JSON.stringify(data)}`,
    },
  ]);
  const value = extractJSONObject(raw);
  return {
    overview: asString(value.overview),
    common_ground: asArray(value.common_ground),
    key_differences: asArray(value.key_differences),
    research_gaps: asArray(value.research_gaps),
    candidate_topics: asArray(value.candidate_topics),
  };
}
