// True OpenAI Responses function-calling loop. Every customer turn asks
// GPT to choose an action; the authorized server executes it and feeds
// verified tool output back for a natural reply. No browser-side API keys.
import {NexOpenAIError,configuredModel,hasApiKey,providerError,extractResponseText,safeHistory} from "./openaiClient.mjs";
import {ACTION_TOOL,parseAgentAction} from "./agentRuntime.mjs";
const API_URL="https://api.openai.com/v1/responses";
const validInput=x=>x&&typeof x==="object"&&!Array.isArray(x);
async function responseRequest({key,model,body,fetchImpl=fetch}){
 if(!hasApiKey(key))throw new NexOpenAIError("OPENAI_NOT_CONFIGURED","A chave da API OpenAI ainda não está configurada.");
 let response;
 try{
  response=await fetchImpl(API_URL,{
   method:"POST",
   headers:{"content-type":"application/json",authorization:"Bearer "+String(key).trim()},
   body:JSON.stringify({model:configuredModel(model),store:false,...body}),
   redirect:"manual",
   signal:AbortSignal.timeout(12500)
  });
 }catch(e){
  const timedOut=e?.name==="TimeoutError"||e?.name==="AbortError";
  throw new NexOpenAIError(timedOut?"OPENAI_TIMEOUT":"OPENAI_NETWORK",
   timedOut?"Tempo limite da IA atingido.":"Falha na conexão com a API da IA.");
 }
 if(!response?.ok){
  let reason="";
  try{
   const raw=await response.text();
   if(raw.length<=12000)reason=String(JSON.parse(raw)?.error?.code||"").slice(0,70);
  }catch{}
  throw providerError(response?.status||503,reason);
 }
 let data;
 try{data=await response.json();}catch{
  throw new NexOpenAIError("OPENAI_RESPONSE_INVALID","Resposta inválida da API.");
 }
 if(data?.status&&data.status!=="completed")throw new NexOpenAIError("OPENAI_INCOMPLETE","Resposta da IA não foi concluída.");
 if(!Array.isArray(data.output))throw new NexOpenAIError("OPENAI_RESPONSE_INVALID","Resposta de ferramenta ausente.");
 return data;
}
// Recent messages plus explicitly verified long-term preferences are the safe
// bounded AI context; the complete transcript remains in the tenant database.
const limitHistory=(history)=>safeHistory(history,18).slice(-18);
export async function requestAgentToolPlan({key,model,instructions,history=[],message,state,fetchImpl=fetch}){
 if(!validInput(state))throw new NexOpenAIError("AGENT_INPUT","Estado de conversa inválido.");
 const input=[...limitHistory(history),{
  role:"user",
  content:JSON.stringify({customer_message:String(message||"").slice(0,1200),
   current_state:state})
 }];
 const result=await responseRequest({key,model,fetchImpl,body:{
  instructions:String(instructions||"").slice(0,15000),
  input,tools:[ACTION_TOOL],
  tool_choice:{type:"function",name:ACTION_TOOL.name},
  parallel_tool_calls:false,
  max_output_tokens:380
 }});
 const calls=result.output.filter(item=>item.type==="function_call");
 if(calls.length!==1)throw new NexOpenAIError("AGENT_TOOL_MISSING","A IA não selecionou uma única ação.");
 let plan;
 try{plan=parseAgentAction(calls[0]);}catch{
  throw new NexOpenAIError("AGENT_TOOL_INVALID","A IA retornou uma ação inválida.");
 }
 return {plan,call:calls[0],input,output:result.output};
}
export async function requestAgentNaturalReply({key,model,instructions,toolTurn,verified,fetchImpl=fetch}){
 const data={...verified};
 // Do not leak IDs, access details or internal request credentials.
 for(const key of ["organization_id","contact_key","webhook_id","request_id","phone"])delete data[key];
 const input=[...toolTurn.input,...toolTurn.output,{
  type:"function_call_output",call_id:toolTurn.call.call_id,output:JSON.stringify(data).slice(0,12500)
 }];
 const result=await responseRequest({key,model,fetchImpl,body:{
  instructions:String(instructions||"").slice(0,15000),
  input,max_output_tokens:420
 }});
 const text=extractResponseText(result);
 if(!text)throw new NexOpenAIError("AGENT_REPLY_EMPTY","A IA não respondeu após consultar o sistema.");
 return text.slice(0,1600);
}
