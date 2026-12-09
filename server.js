const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const root = __dirname;
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const port = process.env.PORT || 5173;
const provider = (process.env.AI_PROVIDER || "openai").toLowerCase();

const ideaSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          title: { type: "string" }, area: { type: "string" }, industry: { type: "string" },
          description: { type: "string" }, stack: { type: "string" }, fit: { type: "string" },
          level: { type: "string" }, feasibility: { type: "string" }, evidence: { type: "string" },
          tags: { type: "array", items: { type: "string" } }
        }, required: ["title", "area", "industry", "description", "stack", "fit", "level", "feasibility", "evidence", "tags"]
      }
    }
  }, required: ["ideas"]
};

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  response.end(JSON.stringify(body));
}

async function providerError(response, name) {
  const body = await response.text();
  let detail = "";
  if (body) {
    try {
      const data = JSON.parse(body);
      detail = data.error?.message || data.message || "";
    } catch {
      detail = "";
    }
  }
  return new Error(`${name} request failed (${response.status})${detail ? `: ${detail}` : ""}`);
}

async function askAgent(role, input, useWeb = false) {
  if (provider === "gemini") return askGeminiAgent(role, input, useWeb);
  if (provider === "groq") return askGroqAgent(role, input);
  return askOpenAIAgent(role, input, useWeb);
}

async function askGroqAgent(role, input) {
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
      messages: [{ role: "system", content: role }, { role: "user", content: input }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "capstone_ideas", strict: true, schema: ideaSchema }
      }
    })
  };
  let result = await fetch("https://api.groq.com/openai/v1/chat/completions", options);
  const retryAfter = Number(result.headers.get("retry-after"));
  if (result.status === 429 && retryAfter > 0 && retryAfter <= 10) {
    await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
    result = await fetch("https://api.groq.com/openai/v1/chat/completions", options);
  }
  if (!result.ok) throw await providerError(result, "Groq");
  const data = await result.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Groq returned no structured output");
  return { data: JSON.parse(text), sources: [] };
}

async function askOpenAIAgent(role, input, useWeb) {
  const payload = {
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    instructions: role,
    input,
    text: { format: { type: "json_schema", name: "capstone_ideas", strict: true, schema: ideaSchema } }
  };
  if (useWeb) payload.tools = [{ type: "web_search" }];
  const result = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: JSON.stringify(payload)
  });
  if (!result.ok) throw await providerError(result, "OpenAI");
  const data = await result.json();
  const text = data.output_text || data.output?.flatMap(item => item.content || []).find(item => item.type === "output_text")?.text;
  if (!text) throw new Error("OpenAI returned no structured output");
  const sources = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      for (const annotation of content.annotations || []) {
        if (annotation.type === "url_citation" && annotation.url) {
          sources.push({ title: annotation.title || annotation.url, url: annotation.url });
        }
      }
    }
    for (const source of item.action?.sources || []) {
      if (source.url) sources.push({ title: source.title || source.url, url: source.url });
    }
  }
  return { data: JSON.parse(text), sources: uniqueSources(sources) };
}

async function searchTavily(preferences, candidates) {
  const titles = candidates.slice(0, 6).map(idea => idea.title).join("; ");
  const interest = preferences.interest === "any" ? "IT and computer science" : preferences.interest;
  const industry = preferences.industry === "any" ? "any industry" : preferences.industry;
  const improvementFocus = preferences.innovation === "improve"
    ? "existing solutions, their evaluated limitations, and opportunities to improve them"
    : "research gaps, existing solutions, and opportunities for useful innovation";
  const searches = [
    {
      category: "research",
      query: `Peer-reviewed studies, systematic reviews, or technical papers about ${interest} in ${industry}. Focus on findings, methods, limitations, and ${improvementFocus}. Related project concepts: ${titles}`,
      domains: ["arxiv.org", "pubmed.ncbi.nlm.nih.gov", "openalex.org", "semanticscholar.org", "doaj.org", "dl.acm.org", "ieeexplore.ieee.org"]
    },
    {
      category: "datasets",
      query: `Documented, publicly accessible datasets related to ${interest} in ${industry} and these project concepts: ${titles}. Find the dataset landing page, publisher, access or API details, and license.`,
      domains: ["data.gov", "data.gov.ph", "data.europa.eu", "data.worldbank.org", "ourworldindata.org", "zenodo.org", "figshare.com", "registry.opendata.aws", "data.un.org"]
    }
  ];
  const findingsByCategory = await Promise.all(searches.map(async search => {
    const result = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query: search.query,
        search_depth: "basic",
        max_results: 3,
        include_domains: search.domains,
        include_answer: false,
        include_raw_content: false
      })
    });
    if (!result.ok) throw await providerError(result, "Tavily");
    const data = await result.json();
    return (data.results || []).map(source => ({
      category: search.category,
      title: source.title || source.url,
      url: source.url,
      content: (source.content || "").slice(0, 600)
    }));
  }));
  const findings = findingsByCategory.flat();
  return {
    findings,
    sources: uniqueSources(findings.map(({ title, url, category }) => ({ title, url, category })))
  };
}

async function askGeminiAgent(role, input, useWeb) {
  const toGeminiSchema = value => {
    const converted = {};
    if (value.type) converted.type = value.type.toUpperCase();
    if (value.properties) converted.properties = Object.fromEntries(Object.entries(value.properties).map(([key, child]) => [key, toGeminiSchema(child)]));
    if (value.items) converted.items = toGeminiSchema(value.items);
    if (value.required) converted.required = value.required;
    return converted;
  };
  const schema = toGeminiSchema(ideaSchema);
  const generate = async (instructions, content, search, structured) => {
    const result = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-3.6-flash"}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: "user", parts: [{ text: content }] }],
        ...(search ? { tools: [{ google_search: {} }] } : {}),
        ...(structured ? { generationConfig: { responseMimeType: "application/json", responseSchema: schema } } : {})
      })
    });
    if (!result.ok) throw await providerError(result, "Gemini");
    return result.json();
  };
  let sources = [];
  let content = input;
  let instructions = role;
  if (useWeb) {
    const research = await generate(`${role} Return concise factual findings from web search, not JSON.`, input, true, false);
    const candidate = research.candidates?.[0];
    const findings = candidate?.content?.parts?.find(part => part.text)?.text;
    if (!findings) throw new Error("Gemini returned no web research");
    sources = candidate.groundingMetadata?.groundingChunks
      ?.map(chunk => chunk.web)
      .filter(source => source?.uri)
      .map(source => ({ title: source.title || source.uri, url: source.uri })) || [];
    content = JSON.stringify({ request: input, researchFindings: findings, sources });
    instructions = "You are the Research Agent. Convert the supplied web research into reviewed capstone project cards that follow the requested schema. Ground evidence in the supplied findings, do not invent facts or sources, and do not copy existing projects.";
  }
  const data = await generate(instructions, content, false, true);
  const text = data.candidates?.[0]?.content?.parts?.find(part => part.text)?.text;
  if (!text) throw new Error("Gemini returned no structured output");
  return { data: JSON.parse(text), sources: uniqueSources(sources) };
}

function uniqueSources(sources) {
  const seen = new Set();
  return sources.filter(source => {
    try {
      const url = new URL(source.url);
      if (!["http:", "https:"].includes(url.protocol) || seen.has(url.href)) return false;
      seen.add(url.href);
      source.url = url.href;
      return true;
    } catch {
      return false;
    }
  }).slice(0, 12);
}

function innovationGuidance(direction) {
  if (direction === "new") {
    return "Prioritize original concepts or novel combinations that address an underserved need. Use research to check for similar work, and do not claim an idea is the first of its kind.";
  }
  if (direction === "improve") {
    return "Build on a real existing solution found in the research and propose a specific, useful improvement. Explain what exists and what the project would improve; avoid simple clones or adding AI without a clear reason.";
  }
  return "Include a thoughtful mix of original concepts and meaningful improvements to existing solutions, guided by the research.";
}

async function generateIdeas(preferences) {
  if (provider === "groq") return generateGroqIdeas(preferences);
  const brief = JSON.stringify(preferences);
  const direction = innovationGuidance(preferences.innovation);
  const generated = await askAgent(`You are the Idea Generator Agent. Create 8 original, realistic capstone project ideas for IT and computer science students. Respect the preferences. ${direction} Return concise cards. Leave evidence as an empty string and feasibility as a first estimate.`, brief);
  const researchRole = `You are the Research Agent. Review these capstone candidates against current public projects, research, open datasets, and industry needs. Keep promising ideas, improve their tech stack and industry fit, and write a short evidence note grounded in the supplied search findings. ${direction} Do not copy existing projects or invent facts or sources. Return the same card shape.`;
  const researched = await askAgent(researchRole, JSON.stringify({
    preferences,
    candidates: generated.data.ideas
  }), true);
  const researchSources = researched.sources;
  const checked = await askAgent("You are the Feasibility Agent. Pressure-test each candidate for a student team. Keep only ideas that can produce a credible working demo. Set feasibility to a score like '8/10' and fit to a realistic duration. Adjust level, stack, description, and evidence when needed. Return the same card shape.", JSON.stringify({ preferences, candidates: researched.data.ideas, researchSources }), false);
  const reviewed = await askAgent(`You are the Overview Agent. Deduplicate and rank these reviewed capstone ideas by relevance and feasibility. ${direction} Return the best 6 cards first. Be specific, useful, and honest. Do not add sources that are not in the supplied researchSources. Return only the required card shape.`, JSON.stringify({ preferences, candidates: checked.data.ideas, researchSources }), false);
  return { ideas: reviewed.data.ideas.slice(0, 6), sources: researchSources };
}

async function generateGroqIdeas(preferences) {
  const direction = innovationGuidance(preferences.innovation);
  const generated = await askGroqAgent(`You are the Idea Generator Agent. Create 6 original, realistic capstone ideas for IT and computer science students. Respect the preferences. ${direction} Keep titles concise and descriptions to one sentence. Leave evidence empty and feasibility as a first estimate.`, JSON.stringify(preferences));
  const search = await searchTavily(preferences, generated.data.ideas);
  const reviewed = await askGroqAgent(`You are the Research, Feasibility, and Curator team. Use the supplied peer-reviewed research and dataset landing pages to improve and validate these candidate projects. ${direction} Prefer documented research findings over blogs or marketing pages. Where relevant, name the specific dataset, its publisher, and how a student could access it. State the actual finding or limitation that motivates each project. If the search did not verify a suitable dataset, say so and suggest a feasible alternative; never invent a paper, dataset, license, or result. Keep scope realistic for the specified student level and team size, rank the strongest ideas, and return no more than 6 concise cards. Evidence must reflect the supplied findings.`, JSON.stringify({
    preferences,
    candidates: generated.data.ideas,
    searchFindings: search.findings,
    researchSources: search.sources
  }));
  return { ideas: reviewed.data.ideas.slice(0, 6), sources: search.sources };
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const configured = provider === "gemini" ? process.env.GEMINI_API_KEY
    : provider === "groq" ? process.env.GROQ_API_KEY && process.env.TAVILY_API_KEY
      : process.env.OPENAI_API_KEY;
  if (requestUrl.pathname === "/api/status") return sendJson(response, 200, { aiEnabled: Boolean(configured), provider });
  if (requestUrl.pathname === "/api/generate-ideas" && request.method === "POST") {
    if (!configured) return sendJson(response, 503, { error: "AI is not configured" });
    let body = "";
    request.on("data", chunk => { body += chunk; });
    request.on("end", async () => {
      try { sendJson(response, 200, await generateIdeas(JSON.parse(body))); }
      catch (error) { console.error(error.message); sendJson(response, 502, { error: "The idea team could not complete this run." }); }
    });
    return;
  }
  const requested = request.url === "/" ? "/index.html" : request.url;
  const file = path.join(root, requested);
  if (!file.startsWith(root) || !fs.existsSync(file)) {
    response.writeHead(404); response.end("Not found"); return;
  }
  response.writeHead(200, { "Content-Type": types[path.extname(file)] || "text/plain" });
  fs.createReadStream(file).pipe(response);
});

server.listen(port, () => console.log(`Capstone running at http://localhost:${port}`));
