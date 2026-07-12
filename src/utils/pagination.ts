import { EmbedBuilder, type ColorResolvable } from 'discord.js';

export interface Page {
  title: string;
  description: string;
}

export function buildPageEmbed(
  pages: Page[],
  index: number,
  color: ColorResolvable,
): EmbedBuilder {
  const page = pages[index]!;
  return new EmbedBuilder()
    .setTitle(page.title)
    .setDescription(page.description)
    .setColor(color)
    .setFooter({ text: `Page ${index + 1}/${pages.length}` });
}

export function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}
