// Turn WhatsApp single-asterisk emphasis into standard Markdown bold.
// ReactMarkdown renders it as safe React nodes; never inject raw HTML.
export function whatsappToMarkdown(value){
 const text=String(value??"");
 const isEscaped=(index)=>{
  let slashes=0;
  for(let i=index-1;i>=0&&text[i]==="\\";i--) slashes++;
  return slashes%2===1;
 };
 let result="";
 for(let i=0;i<text.length;){
  if(text[i]!=="*"||isEscaped(i)||text[i-1]==="*"||text[i+1]==="*"){
   result+=text[i++];
   continue;
  }
  let close=-1;
  for(let j=i+1;j<text.length&&text[j]!=="\n";j++){
   if(text[j]!=="*"||isEscaped(j)) continue;
   if(text[j-1]==="*"||text[j+1]==="*") break;
   close=j;
   break;
  }
  if(close<0){
   result+=text[i++];
   continue;
  }
  result+="**"+text.slice(i+1,close)+"**";
  i=close+1;
 }
 return result;
}
