const ideas = [
  { title: "Campus knowledge exchange", area: "Web app", industry: "Education", description: "A peer-to-peer platform that turns unused student expertise into quick, trackable help sessions.", stack: "Next.js · Supabase", fit: "4–6 weeks", level: "Intermediate", tags: ["web", "education"] },
  { title: "Clinic queue companion", area: "Data + mobile", industry: "Healthcare", description: "Help small clinics predict waiting times and give patients a calmer, more transparent visit.", stack: "React Native · Python", fit: "6–8 weeks", level: "Intermediate", tags: ["data", "healthcare"] },
  { title: "Phishproof practice lab", area: "Cybersecurity", industry: "Business", description: "A safe simulation that teaches teams to recognize social engineering through realistic, measurable scenarios.", stack: "Vue · Node.js", fit: "4–6 weeks", level: "Beginner", tags: ["security", "business"] },
  { title: "Food rescue route planner", area: "AI + web", industry: "Community", description: "Match surplus food with nearby community groups using demand signals and smarter delivery routes.", stack: "Next.js · Maps API", fit: "6–8 weeks", level: "Intermediate", tags: ["ai", "community"] },
  { title: "Microgrid monitor", area: "IoT dashboard", industry: "Environment", description: "Make energy use visible for small buildings and flag patterns that suggest waste or equipment trouble.", stack: "React · MQTT · Python", fit: "8–10 weeks", level: "Advanced", tags: ["iot", "environment"] },
  { title: "Plain-language policy reader", area: "AI + accessibility", industry: "Public good", description: "Turn dense public documents into clear summaries while keeping the source, uncertainty, and context visible.", stack: "Python · OpenAI API", fit: "4–6 weeks", level: "Intermediate", tags: ["ai", "community"] },
  { title: "Study sprint coach", area: "AI + mobile", industry: "Education", description: "A gentle planning tool that turns a course outline into realistic study sprints and learns from missed plans.", stack: "Flutter · Firebase", fit: "4–6 weeks", level: "Beginner", tags: ["ai", "education"] },
  { title: "Small business risk radar", area: "Data dashboard", industry: "Business", description: "Give local businesses a simple view of cash-flow and inventory signals before small problems become emergencies.", stack: "Svelte · SQLite", fit: "6–8 weeks", level: "Intermediate", tags: ["data", "business"] }
];

let shown = [...ideas].slice(0, 6);
let saved = JSON.parse(localStorage.getItem("capstone-saved") || "[]");
let aiEnabled = true;
const list = document.querySelector("#idea-list");
const savedList = document.querySelector("#saved-list");

function renderIdeas() {
  list.innerHTML = shown.map((idea, index) => `
    <article class="idea-card">
      <div class="idea-top"><span class="tag">${idea.area}</span><span class="tag orange">${idea.industry}</span></div>
      <button class="save-button ${saved.includes(idea.title) ? "saved" : ""}" data-save="${index}" aria-label="${saved.includes(idea.title) ? "Remove" : "Save"} ${idea.title}">${saved.includes(idea.title) ? "♥" : "♡"}</button>
      <h3>${idea.title}</h3><p>${idea.description}</p>
      <div class="idea-meta"><span>✦ ${idea.stack}</span><span>◷ ${idea.fit}</span><span>◌ ${idea.level}</span></div>
    </article>`).join("");
  document.querySelector("#result-count").textContent = `${shown.length} ideas`;
  list.querySelectorAll("[data-save]").forEach(button => button.addEventListener("click", () => toggleSaved(shown[button.dataset.save])));
}

function renderSaved() {
  document.querySelector("#saved-count").textContent = saved.length;
  savedList.innerHTML = saved.length ? saved.map(title => { const idea = ideas.find(item => item.title === title); return `<article class="saved-item"><h3>${idea.title}</h3><p>${idea.industry} · ${idea.stack}</p></article>`; }).join("") : '<p class="empty-state">Save an idea to keep it here while you explore.</p>';
}

function toggleSaved(idea) {
  saved = saved.includes(idea.title) ? saved.filter(title => title !== idea.title) : [...saved, idea.title];
  localStorage.setItem("capstone-saved", JSON.stringify(saved)); renderIdeas(); renderSaved();
}

document.querySelector("#idea-form").addEventListener("submit", event => {
  event.preventDefault();
  const preferences = { interest: document.querySelector("#interest").value, industry: document.querySelector("#industry").value, level: document.querySelector("#level").value, team: document.querySelector("#team").value };
  const key = document.querySelector("#gemini-key").value.trim();
  if (key || aiEnabled) return generateWithAgents(preferences, key);
  filterLocalIdeas(preferences);
});

function filterLocalIdeas({ interest, industry }) {
  const filtered = ideas.filter(idea => (interest === "any" || idea.tags.includes(interest)) && (industry === "any" || idea.tags.includes(industry)));
  shown = filtered.length ? filtered : ideas.filter(idea => interest === "any" || idea.tags.includes(interest));
  document.querySelector("#results-title").textContent = filtered.length ? "Your first shortlist" : "A wider starting point";
  renderIdeas(); document.querySelector("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function generateWithAgents(preferences, key) {
  const button = document.querySelector("#idea-form button[type=submit]");
  button.disabled = true; button.innerHTML = "The idea team is thinking…";
  document.querySelector("#results-title").textContent = "Researching your shortlist…";
  try {
    const headers = { "Content-Type": "application/json" }; if (key) headers["x-gemini-api-key"] = key;
    const response = await fetch("/api/generate-ideas", { method: "POST", headers, body: JSON.stringify(preferences) });
    if (!response.ok) throw new Error("Agent run failed");
    const result = await response.json();
    shown = result.ideas; document.querySelector("#results-title").textContent = "Your agent-reviewed shortlist"; renderIdeas(); document.querySelector("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    document.querySelector("#results-title").textContent = "A little inspiration";
    filterLocalIdeas(preferences);
    alert("The AI team is unavailable, so we showed the local starter ideas instead.");
  } finally { button.disabled = false; button.innerHTML = "Generate ideas <span>→</span>"; }
}

document.querySelector("#more-ideas").addEventListener("click", () => {
  const next = ideas.find(idea => !shown.some(current => current.title === idea.title));
  if (next) shown = [...shown, next]; else document.querySelector("#more-ideas").textContent = "You’ve seen the full set ✦";
  renderIdeas();
});

document.querySelector("#start-over").addEventListener("click", () => { document.querySelector("#idea-form").reset(); shown = ideas.slice(0, 6); document.querySelector("#results-title").textContent = "A little inspiration"; renderIdeas(); window.scrollTo({ top: 0, behavior: "smooth" }); });
fetch("/api/status").then(response => response.json()).then(status => { aiEnabled = status.aiEnabled; }).catch(() => {});
renderIdeas(); renderSaved();
