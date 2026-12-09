# Capstone Generator

The first frontend MVP for a capstone idea discovery website for IT and computer science students.

## Run locally

No build step or package install is required. From this folder, run:

```powershell
node server.js
```

Then open <http://localhost:5173>.

The current version is a client-side prototype. It includes the preference form, idea filtering, browse-more flow, and saved ideas. The idea cards are local seed data; the multi-agent backend is the next implementation step.

## Enable the agent team

Set your provider and API key in the shell before starting the server. Never put this key in `app.js` or commit it to GitHub.

```powershell
$env:AI_PROVIDER = "gemini"
$env:GEMINI_API_KEY = "your_gemini_api_key_here"
node server.js
```

With the key set, **Generate ideas** runs the Idea Generator, Research, Feasibility, and Overview agents through Gemini. Use `AI_PROVIDER=openai` and `OPENAI_API_KEY` to switch back to OpenAI. Without a key, the site uses the local starter ideas.
