let shown = [];
let saved = JSON.parse(localStorage.getItem("capstone-saved") || "[]")
  .map(item => typeof item === "string" ? { title: item, industry: "", stack: "" } : item)
  .filter(item => item && typeof item.title === "string");
const list = document.querySelector("#idea-list");
const savedList = document.querySelector("#saved-list");
const form = document.querySelector("#idea-form");
const generateButton = form.querySelector('button[type="submit"]');
const moreIdeasButton = document.querySelector("#more-ideas");

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function renderIdeas() {
  list.innerHTML = shown.length ? shown.map((idea, index) => `
    <article class="idea-card">
      <div class="idea-top"><span class="tag">${escapeHtml(idea.area)}</span><span class="tag orange">${escapeHtml(idea.industry)}</span></div>
      <button class="save-button ${saved.some(item => item.title === idea.title) ? "saved" : ""}" data-save="${index}" aria-label="${saved.some(item => item.title === idea.title) ? "Remove" : "Save"} ${escapeHtml(idea.title)}">${saved.some(item => item.title === idea.title) ? "♥" : "♡"}</button>
      <h3>${escapeHtml(idea.title)}</h3><p>${escapeHtml(idea.description)}</p>
      <div class="idea-meta"><span>✦ ${escapeHtml(idea.stack)}</span><span>◷ ${escapeHtml(idea.fit)}</span><span>◌ ${escapeHtml(idea.level)}</span></div>
      ${idea.feasibility ? `<p class="feasibility">Feasibility: ${escapeHtml(idea.feasibility)}</p>` : ""}
      ${idea.evidence ? `<p class="evidence">${escapeHtml(idea.evidence)}</p>` : ""}
    </article>`).join("") : '<p class="empty-state">Choose your direction and generate a research-backed shortlist to get started.</p>';
  document.querySelector("#result-count").textContent = `${shown.length} ideas`;
  list.querySelectorAll("[data-save]").forEach(button => button.addEventListener("click", () => toggleSaved(shown[button.dataset.save])));
  moreIdeasButton.disabled = shown.length === 0;
}

function renderSources(sources = []) {
  const section = document.querySelector("#research-sources");
  const safeSources = sources.filter(source => {
    try { return ["http:", "https:"].includes(new URL(source.url).protocol); }
    catch { return false; }
  });
  section.hidden = safeSources.length === 0;
  section.innerHTML = safeSources.length ? `<h3>Research papers &amp; dataset sources</h3><ul>${safeSources.map(source => `
    <li><span class="source-category">${escapeHtml(source.category === "datasets" ? "Dataset" : source.category === "research" ? "Research" : "Source")}</span><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title || source.url)}</a></li>`).join("")}</ul>` : "";
}

function renderSaved() {
  document.querySelector("#saved-count").textContent = saved.length;
  savedList.innerHTML = saved.length ? saved.map(idea => `<article class="saved-item"><h3>${escapeHtml(idea.title)}</h3><p>${escapeHtml(idea.industry)}${idea.industry && idea.stack ? " · " : ""}${escapeHtml(idea.stack)}</p></article>`).join("") : '<p class="empty-state">Save an idea to keep it here while you explore.</p>';
}

function toggleSaved(idea) {
  saved = saved.some(item => item.title === idea.title)
    ? saved.filter(item => item.title !== idea.title)
    : [...saved, idea];
  localStorage.setItem("capstone-saved", JSON.stringify(saved));
  renderIdeas();
  renderSaved();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const preferences = {
    interest: document.querySelector("#interest").value,
    industry: document.querySelector("#industry").value,
    innovation: document.querySelector("#innovation").value,
    level: document.querySelector("#level").value,
    team: document.querySelector("#team").value
  };
  generateButton.disabled = true;
  moreIdeasButton.disabled = true;
  generateButton.textContent = "The idea team is researching…";
  document.querySelector("#results-title").textContent = "Researching current projects and needs…";
  document.querySelector("#results-message").textContent = "";
  renderSources();

  try {
    const response = await fetch("/api/generate-ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preferences)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The idea team could not complete this run.");
    shown = result.ideas;
    document.querySelector("#results-title").textContent = "Your agent-researched shortlist";
    renderSources(result.sources);
    renderIdeas();
    document.querySelector("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    document.querySelector("#results-title").textContent = "Couldn’t generate your shortlist";
    document.querySelector("#results-message").textContent = error.message;
  } finally {
    generateButton.disabled = false;
    generateButton.innerHTML = 'Generate ideas <span>→</span>';
    moreIdeasButton.disabled = shown.length === 0;
  }
});

moreIdeasButton.addEventListener("click", () => form.requestSubmit());

document.querySelector("#start-over").addEventListener("click", () => {
  form.reset();
  shown = [];
  renderSources();
  document.querySelector("#results-message").textContent = "";
  document.querySelector("#results-title").textContent = "A little inspiration";
  renderIdeas();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

async function loadStatus() {
  const status = document.querySelector("#service-status");
  try {
    const response = await fetch("/api/status");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not check the AI service.");
    generateButton.disabled = !result.aiEnabled;
    status.textContent = result.aiEnabled
      ? result.provider === "groq"
        ? "Research is powered by Groq and Tavily web search."
        : `Research is powered by ${result.provider} with web search.`
      : `AI is not configured. Set ${result.provider === "gemini" ? "GEMINI_API_KEY" : result.provider === "groq" ? "GROQ_API_KEY and TAVILY_API_KEY" : "OPENAI_API_KEY"} on the server to enable research.`;
  } catch (error) {
    generateButton.disabled = true;
    status.textContent = error.message;
  }
}

renderIdeas();
renderSaved();
loadStatus();
