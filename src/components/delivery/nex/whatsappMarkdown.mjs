// Turn WhatsApp single-asterisk emphasis into standard Markdown bold.
// ReactMarkdown renders it as safe React nodes; never inject raw HTML.
export function whatsappToMarkdown(value){
 return String(value??"").replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g,"**$1**");
}
