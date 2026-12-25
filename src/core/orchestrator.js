const workers = [
  ["architect", "Architect", ["architecture", "plan", "structure"]],
  ["developer", "Developer", ["java", "code", "logic"]],
  ["bedrock-developer", "Bedrock Developer", ["bedrock", "script", "json"]],
  ["designer", "Designer", ["texture", "model", "gui", "visual"]],
  ["recipe-designer", "Recipe Designer", ["recipe", "crafting", "loot"]],
  ["builder", "Builder", ["build", "compile", "package"]],
  ["tester", "Tester", ["test", "validate", "compatibility"]],
  ["bug-hunter", "Bug Hunter", ["bug", "crash", "error"]],
  ["fixer", "Fixer", ["fix", "repair", "correct"]],
  ["reviewer", "Reviewer", ["review", "security", "quality"]]
].map(([id, name, capabilities]) => ({ id, name, capabilities }));

const scopes = {
  architect: ["project:read", "plan:write"],
  developer: ["project:read", "code:write"],
  "bedrock-developer": ["project:read", "code:write", "pack:validate"],
  designer: ["asset:generate", "asset:read"],
  "recipe-designer": ["project:read", "recipe:write"],
  builder: ["build:request", "logs:read"],
  tester: ["test:run", "logs:read"],
  "bug-hunter": ["logs:read", "project:read"],
  fixer: ["backup:create", "code:write", "test:run"],
  reviewer: ["project:read", "security:review"]
};

export const orchestrator = {
  listWorkers: () => workers.map(w => ({ ...w, permissions: scopes[w.id] })),
  async run({ project, prompt }) {
    const lower = prompt.toLowerCase();
    const selected = project.platform === "bedrock"
      ? ["architect", "bedrock-developer", "tester", "reviewer"]
      : ["architect", "developer", "tester", "reviewer"];
    if (/texture|model|animation|sound|gui/.test(lower)) selected.push("designer");
    if (/recipe|crafting|loot/.test(lower)) selected.push("recipe-designer");
    if (/bug|crash|error|fix/.test(lower)) selected.push("bug-hunter", "fixer");
    const plan = selected.map(id => {
      const w = workers.find(x => x.id === id);
      return { worker: w.name, status: "planned", permissions: scopes[id] };
    });
    if (!process.env.AI_API_KEY) {
      return {
        status: "needs_ai_provider",
        message: "De workerplanning is uitgevoerd, maar er is nog geen AI-provider geconfigureerd. Voeg AI_PROVIDER, AI_API_KEY en AI_MODEL toe om echte codegeneratie te activeren.",
        projectId: project.id, plan,
        generatedFiles: [],
        safety: "Geen code uitgevoerd of gewijzigd."
      };
    }
    return {
      status: "provider_adapter_required",
      message: "AI-credentials zijn aanwezig, maar een provideradapter moet expliciet worden geconfigureerd voordat codegeneratie wordt geactiveerd.",
      projectId: project.id, plan, generatedFiles: []
    };
  }
};
