// Discord slash names: lowercase, no camelCase, max 32 chars
export function toSlashName(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

export function moduleMatchesSlash(module: string, slashCommandName: string): boolean {
  return toSlashName(module) === slashCommandName;
}
