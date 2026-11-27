const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

const embedCommands = [
  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Stuur een embed via Vissstick (admin only)')
    .addStringOption(option =>
      option
        .setName('titel')
        .setDescription('Titel van de embed')
        .setRequired(true)
        .setMaxLength(256)
    )
    .addStringOption(option =>
      option
        .setName('tekst')
        .setDescription('Tekst van de embed (gebruik \\n voor een nieuwe regel)')
        .setRequired(true)
        .setMaxLength(4000)
    )
];

async function handleEmbedCommands(interaction) {
  if (interaction.commandName !== 'embed') {
    return false;
  }

  if (!interaction.member?.permissions?.has('Administrator')) {
    await interaction.reply({
      content: '❌ Je hebt geen permissie om dit commando te gebruiken.',
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const embed = new EmbedBuilder()
      .setColor(0x0099FF)
      .setTitle(interaction.options.getString('titel'))
      // Slash command opties kunnen geen enters bevatten, dus \n wordt omgezet
      .setDescription(interaction.options.getString('tekst').replace(/\\n/g, '\n'));

    // Los kanaalbericht, zodat niet zichtbaar is wie het commando gebruikte
    await interaction.channel.send({ embeds: [embed] });
    await interaction.editReply({ content: '✅ Embed verstuurd.' });
  } catch (error) {
    console.error('[EMBED COMMAND] Error:', error);
    if (interaction.deferred) {
      await interaction.editReply({ content: '❌ Kon de embed niet versturen. Heeft de bot rechten in dit kanaal?' }).catch(() => {});
    }
  }

  return true;
}

module.exports = {
  embedCommands,
  handleEmbedCommands
};
