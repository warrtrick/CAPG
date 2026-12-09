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

async function askAgent(role, input, useWeb = false, requestKey = "") {
  if (provider === "gemini" || requestKey) return askGeminiAgent(role, input, requestKey || process.env.GEMINI_API_KEY);
  const payload = {
    model: process.env.OPENAI_MODEL || "gpt-6.2-astra",
    instructions: role,
    input,
    text: { format: { type: "json_schema", name: "capstone_ideas", strict: true, schema: ideaSchema } }
  };
  if (useWeb) payload.tools = [{ type: "web_search" }];
  const result = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: JSON.stringify(payload)
  });
  if (!result.ok) throw new Error(`OpenAI request failed (${result.status})`);
  const data = await result.json();
  const text = data.output_text || data.output?.flatMap(item => item.content || []).find(item => item.type === "output_text")?.text;
  if (!text) throw new Error("OpenAI returned no structured output");
  return JSON.parse(text);
}

async function askGeminiAgent(role, input, apiKey) {
  const toGeminiSchema = value => {
    const converted = {};
    if (value.type) converted.type = value.type.toUpperCase();
    if (value.properties) converted.properties = Object.fromEntries(Object.entries(value.properties).map(([key, child]) => [key, toGeminiSchema(child)]));
    if (value.items) converted.items = toGeminiSchema(value.items);
    if (value.required) converted.required = value.required;
    return converted;
  };
  const schema = toGeminiSchema(ideaSchema);
  const result = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-2.5-flash"}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: role }] },
      contents: [{ role: "user", parts: [{ text: input }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema }
    })
  });
  if (!result.ok) throw new Error(`Gemini request failed (${result.status})`);
  const data = await result.json();
  const text = data.candidates?.[0]?.content?.parts?.find(part => part.text)?.text;
  if (!text) throw new Error("Gemini returned no structured output");
  return JSON.parse(text);
}

async function generateIdeas(preferences, requestKey = "") {
  const brief = JSON.stringify(preferences);
  const generated = await askAgent("You are the Idea Generator Agent. Create 8 original, realistic capstone project ideas for IT and computer science students. Respect the preferences. Return concise cards. Leave evidence as an empty string and feasibility as a first estimate.", brief, false, requestKey);
  const researched = await askAgent("You are the Research Agent. Review these candidate capstone ideas against current public projects, research, open datasets, and industry needs. Keep promising ideas, improve their tech stack and industry fit, and put a short source-oriented note in evidence. Do not copy existing projects. Return the same card shape.", JSON.stringify({ preferences, candidates: generated.ideas }), true, requestKey);
  const checked = await askAgent("You are the Feasibility Agent. Pressure-test each candidate for a student team. Keep only ideas that can produce a credible working demo. Set feasibility to a score like '8/10' and fit to a realistic duration. Adjust level, stack, description, and evidence when needed. Return the same card shape.", JSON.stringify({ preferences, candidates: researched.ideas }), false, requestKey);
  return askAgent("You are the Overview Agent. Deduplicate and rank these reviewed capstone ideas by relevance and feasibility. Return the best 6 cards first. Be specific, useful, and honest. Return only the required card shape.", JSON.stringify({ preferences, candidates: checked.ideas }), false, requestKey);
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (requestUrl.pathname === "/api/status") return sendJson(response, 200, { aiEnabled: provider === "gemini" ? Boolean(process.env.GEMINI_API_KEY) : Boolean(process.env.OPENAI_API_KEY), provider });
  if (requestUrl.pathname === "/api/generate-ideas" && request.method === "POST") {
    const requestKey = request.headers["x-gemini-api-key"] || "";
    const configured = requestKey || (provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY);
    if (!configured) return sendJson(response, 503, { error: "AI is not configured" });
    let body = "";
    request.on("data", chunk => { body += chunk; });
    request.on("end", async () => {
      try { sendJson(response, 200, await generateIdeas(JSON.parse(body), requestKey)); }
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
