import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { resolveColor } from '../../palette.js';

interface CustomEmbedOpts {
  title: string;
  description: string;
  colorKey?: string;
  titleEmoji?: string | null;
  image?: string | null;
  thumbnail?: string | null;
  author?: string | null;
  authorIcon?: string | null;
  footer?: string | null;
  footerIcon?: string | null;
}

function resolveEmbedColor(ctx: BotContext, colorKey: string): number {
  return ctx.colors[colorKey] ?? resolveColor(colorKey);
}

function embed(ctx: BotContext, title: string, desc: string, colorKey = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(resolveEmbedColor(ctx, colorKey));
}

function buildCustomEmbed(ctx: BotContext, opts: CustomEmbedOpts): EmbedBuilder {
  const emoji = opts.titleEmoji?.trim();
  const title = emoji ? `${emoji} ${opts.title}` : opts.title;
  const e = new EmbedBuilder()
    .setTitle(title)
    .setDescription(opts.description)
    .setColor(resolveEmbedColor(ctx, opts.colorKey ?? 'primary'));

  if (opts.image) e.setImage(opts.image);
  if (opts.thumbnail) e.setThumbnail(opts.thumbnail);
  if (opts.author) e.setAuthor({ name: opts.author, iconURL: opts.authorIcon ?? undefined });
  if (opts.footer) e.setFooter({ text: opts.footer, iconURL: opts.footerIcon ?? undefined });

  return e;
}

const EMBED_URL_OPTS = [
  { name: 'image', description: 'Large embed image or GIF URL', type: 3, required: false },
  { name: 'thumbnail', description: 'Small top-right image URL', type: 3, required: false },
  { name: 'author', description: 'Author name text (top-left)', type: 3, required: false },
  { name: 'author_icon', description: 'Author icon URL (left of author name)', type: 3, required: false },
  { name: 'footer', description: 'Footer text', type: 3, required: false },
  { name: 'footer_icon', description: 'Footer icon URL', type: 3, required: false },
] as const;

export const messagingModule: ModuleDefinition = {
  name: 'messaging',
  description: 'Send messages and embeds as the bot',

  slashCommands: [
    {
      name: 'say',
      description: 'Send a message as the bot',
      module: 'messaging',
      permission: 'admin.say',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'message', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const message = interaction.options.getString('message', true);
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (!ch?.isTextBased() || !('send' in ch)) {
          await interaction.reply({ content: 'Invalid channel.', ephemeral: true });
          return;
        }
        await ch.send(message);
        await interaction.reply({ embeds: [embed(ctx, 'Sent', `Message sent to ${channel}`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'embed',
      description: 'Send an embed as the bot',
      module: 'messaging',
      permission: 'admin.say',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Channel to send to', type: 7, required: true },
        { name: 'title', description: 'Embed title', type: 3, required: true },
        { name: 'description', description: 'Embed description', type: 3, required: true },
        { name: 'color', description: 'Palette key e.g. blue, red, warning', type: 3, required: false },
        ...EMBED_URL_OPTS,
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const title = interaction.options.getString('title', true);
        const description = interaction.options.getString('description', true);
        const colorKey = interaction.options.getString('color') ?? 'primary';
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (!ch?.isTextBased() || !('send' in ch)) {
          await interaction.reply({ content: 'Invalid channel.', ephemeral: true });
          return;
        }
        const e = buildCustomEmbed(ctx, {
          title,
          description,
          colorKey,
          image: interaction.options.getString('image'),
          thumbnail: interaction.options.getString('thumbnail'),
          author: interaction.options.getString('author'),
          authorIcon: interaction.options.getString('author_icon'),
          footer: interaction.options.getString('footer'),
          footerIcon: interaction.options.getString('footer_icon'),
        });
        await ch.send({ embeds: [e] });
        await interaction.reply({ embeds: [embed(ctx, 'Embed Sent', `Sent to ${channel}`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'announce',
      description: 'Send an announcement embed',
      module: 'messaging',
      permission: 'admin.say',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Channel to announce in', type: 7, required: true },
        { name: 'title', description: 'Announcement title', type: 3, required: true },
        { name: 'message', description: 'Announcement message', type: 3, required: true },
        { name: 'ping_everyone', description: 'Ping @everyone', type: 5, required: false },
        { name: 'title_emoji', description: 'Emoji before title (default 📢)', type: 3, required: false },
        { name: 'color', description: 'Palette key e.g. yellow, red, warning', type: 3, required: false },
        ...EMBED_URL_OPTS,
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const title = interaction.options.getString('title', true);
        const message = interaction.options.getString('message', true);
        const ping = interaction.options.getBoolean('ping_everyone') ?? false;
        const titleEmoji = interaction.options.getString('title_emoji') ?? '📢';
        const colorKey = interaction.options.getString('color') ?? 'warning';
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (!ch?.isTextBased() || !('send' in ch)) {
          await interaction.reply({ content: 'Invalid channel.', ephemeral: true });
          return;
        }
        const e = buildCustomEmbed(ctx, {
          title,
          description: message,
          colorKey,
          titleEmoji,
          image: interaction.options.getString('image'),
          thumbnail: interaction.options.getString('thumbnail'),
          author: interaction.options.getString('author'),
          authorIcon: interaction.options.getString('author_icon'),
          footer: interaction.options.getString('footer'),
          footerIcon: interaction.options.getString('footer_icon'),
        });
        await ch.send({
          content: ping ? '@everyone' : undefined,
          embeds: [e],
        });
        await interaction.reply({ embeds: [embed(ctx, 'Announced', 'Announcement sent.', 'success')], ephemeral: true });
      },
    },
    {
      name: 'dm',
      description: 'DM a user as the bot',
      module: 'messaging',
      permission: 'admin.say',
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'message', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const message = interaction.options.getString('message', true);
        await user.send(message).catch(() => null);
        await interaction.reply({ embeds: [embed(ctx, 'DM Sent', `Messaged ${user.tag}`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'edit',
      description: 'Edit a bot message by ID',
      module: 'messaging',
      permission: 'admin.say',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'message_id', type: 3, required: true },
        { name: 'new_content', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const msgId = interaction.options.getString('message_id', true);
        const content = interaction.options.getString('new_content', true);
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (!ch?.isTextBased() || !('messages' in ch)) return;
        const msg = await ch.messages.fetch(msgId).catch(() => null);
        if (!msg || msg.author.id !== ctx.client.user!.id) {
          await interaction.reply({ content: 'Message not found or not mine.', ephemeral: true });
          return;
        }
        await msg.edit(content);
        await interaction.reply({ embeds: [embed(ctx, 'Edited', 'Message updated.', 'success')], ephemeral: true });
      },
    },
    {
      name: 'react',
      description: 'React to a message as the bot',
      module: 'messaging',
      permission: 'admin.say',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'message_id', type: 3, required: true },
        { name: 'emoji', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const msgId = interaction.options.getString('message_id', true);
        const emoji = interaction.options.getString('emoji', true);
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (!ch?.isTextBased() || !('messages' in ch)) return;
        const msg = await ch.messages.fetch(msgId);
        await msg.react(emoji);
        await interaction.reply({ embeds: [embed(ctx, 'Reacted', `${emoji} added.`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'datetime',
      description: 'Show current date and time',
      module: 'messaging',
      execute: async (ctx, interaction) => {
        const now = new Date();
        const date = now.toLocaleDateString('en-US', { timeZone: ctx.config.timezone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        const time = now.toLocaleTimeString('en-US', { timeZone: ctx.config.timezone, hour: '2-digit', minute: '2-digit', second: '2-digit' });
        await interaction.reply({
          embeds: [embed(ctx, 'Date & Time', `**Timezone:** ${ctx.config.timezone}\n**Date:** ${date}\n**Time:** ${time}`)],
        });
      },
    },
    {
      name: 'button',
      description: 'Send a message with a button',
      module: 'messaging',
      permission: 'admin.say',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'message', type: 3, required: true },
        { name: 'button_label', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const message = interaction.options.getString('message', true);
        const label = interaction.options.getString('button_label', true);
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (!ch?.isTextBased() || !('send' in ch)) return;
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Primary).setCustomId('msg_btn_info'),
        );
        await ch.send({ content: message, components: [row] });
        await interaction.reply({ embeds: [embed(ctx, 'Sent', 'Message with button sent.', 'success')], ephemeral: true });
      },
    },
  ],
};
