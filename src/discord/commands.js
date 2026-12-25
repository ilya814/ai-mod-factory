export const commands = [
  { name: "factory", description: "Open AI Mod Factory commands", options: [] },
  { name: "link", description: "Link your website account using a one-time code", options: [{ name: "code", description: "Eight-digit code from AI Mod Factory Settings", type: 3, required: true }] },
  { name: "projects", description: "List your AI Mod Factory projects", options: [] },
  { name: "create", description: "Create a Minecraft project", options: [
    { name: "name", description: "Project name", type: 3, required: true },
    { name: "platform", description: "java or bedrock", type: 3, required: true, choices: [{ name: "Java", value: "java" }, { name: "Bedrock", value: "bedrock" }] }
  ] },
  { name: "workers", description: "Show the AI specialist workers", options: [] },
  { name: "ask", description: "Ask the AI Mod Factory workers to change your project", options: [
    { name: "project_id", description: "Project ID", type: 3, required: true },
    { name: "prompt", description: "Describe the feature or change", type: 3, required: true }
  ] },
  { name: "build", description: "Request a project build", options: [
    { name: "project_id", description: "Project ID", type: 3, required: true }
  ] }
];
