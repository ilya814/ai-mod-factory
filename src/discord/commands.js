export const commands = [
  { name: "factory", description: "Open AI Mod Factory commands", options: [] },
  { name: "projects", description: "List your AI Mod Factory projects", options: [] },
  { name: "create", description: "Create a Minecraft project", options: [
    { name: "name", description: "Project name", type: 3, required: true },
    { name: "platform", description: "java or bedrock", type: 3, required: true, choices: [{ name: "Java", value: "java" }, { name: "Bedrock", value: "bedrock" }] }
  ] },
  { name: "workers", description: "Show the AI specialist workers", options: [] },
  { name: "build", description: "Request a project build", options: [
    { name: "project_id", description: "Project ID", type: 3, required: true }
  ] }
];
