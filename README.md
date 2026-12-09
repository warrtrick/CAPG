# Capstone Generator

A web-researched capstone idea generator for IT and computer science students, with options to invent a new concept or improve an existing solution.

## Run locally

No build step or package install is required. From this folder, run:

```powershell
node server.js
```

Then open <http://localhost:5173>.

## Configure AI and web research

The server runs four agents: an idea generator, a web researcher, a feasibility reviewer, and a curator. The research agent uses OpenAI web search, Gemini Google Search grounding, or Tavily web search with Groq. The shortlist displays the sources returned by the search. Without the required API keys, generation is disabled rather than replaced with hardcoded sample ideas.

Configure one provider in the shell before starting the server. Keep API keys on the server; do not put them in browser code or commit them.

```powershell
$env:AI_PROVIDER = "openai"
$env:OPENAI_API_KEY = "your_openai_api_key_here"
node server.js
```

To use Gemini instead:

```powershell
$env:AI_PROVIDER = "gemini"
$env:GEMINI_API_KEY = "your_gemini_api_key_here"
node server.js
```

To use Groq for generation and Tavily for web search:

```powershell
$env:AI_PROVIDER = "groq"
$env:GROQ_API_KEY = "your_groq_api_key_here"
$env:TAVILY_API_KEY = "your_tavily_api_key_here"
node server.js
```

Create keys at <https://console.groq.com/keys> and <https://app.tavily.com/home>. Groq's free plan is rate-limited; Tavily's free plan includes 1,000 search credits per month. Optional model overrides are `OPENAI_MODEL` (defaults to `gpt-4.1-mini`), `GEMINI_MODEL` (defaults to `gemini-3.6-flash`), and `GROQ_MODEL` (defaults to `openai/gpt-oss-20b`). Each Groq shortlist makes two model requests and two basic Tavily searches (two search credits), restricted to academic research and open-data sources.
