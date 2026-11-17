// OpenAI Responses API transport. Never call this in the browser.
// No raw provider errors, authorization headers or user messages in logs.
export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
const API_URL = "https://api.openai.com/v1/responses";

export class NexOpenAIError extends Error {
 constructor(code, message, status = 503, diagnostic = "") {
  super(message); this.name = "NexOpenAIError"; this.code = code; this.status = status; this.diagnostic = diagnostic;
 }
}

export function configuredModel(value) {
 const model = String(value || "").trim();
 if (!model) return DEFAULT_OPENAI_MODEL;
 // Prevent unexpected paths / injected headers / arbitrarily large model names.
 return /^[a-zA-Z0-9._-]{3,80}$/.test(model) ? model : DEFAULT_OPENAI_MODEL;
}
export const hasApiKey = value => /^sk-[A-Za-z0-9_-]{12,}$/.test(String(value || "").trim());
// Only emit an allowlisted category, never the raw exception, URL, key or request.
export function safeTransportDiagnostic(error) {
 const code=String(error?.cause?.code||error?.code||"").toUpperCase();
 if(["ENOTFOUND","EAI_AGAIN"].includes(code))return "DNS";
 if(["ECONNREFUSED","ECONNRESET","ENETUNREACH","EHOSTUNREACH","ETIMEDOUT"].includes(code))return "CONNECTIVITY";
 if(["CERT_HAS_EXPIRED","UNABLE_TO_VERIFY_LEAF_SIGNATURE","ERR_TLS_CERT_ALTNAME_INVALID"].includes(code))return "TLS";
 const detail=String(error?.message||"").toLowerCase();
 if(/(?:invalid|illegal|forbidden).{0,90}(?:header|character)|(?:header|character).{0,90}(?:invalid|illegal)/.test(detail))return "INVALID_HEADER";
 if(/abortsignal|abortcontroller|signal.{0,30}not supported/.test(detail))return "UNSUPPORTED_SIGNAL";
 // The hosted runtime may reject some fetch options; keep the category generic
 // instead of guessing, and never expose the raw exception.
 if(/invalid redirect value/.test(detail))return "REDIRECT";
 return "UNCLASSIFIED";
}
export function extractResponseText(payload) {
 const outputs = Array.isArray(payload?.output) ? payload.output : [];
 const texts = [];
 for (const item of outputs) {
  if (item?.type !== "message" || !Array.isArray(item.content)) continue;
  for (const part of item.content) {
   if (part?.type === "output_text" && typeof part.text === "string") texts.push(part.text);
  }
 }
 // Keep the documented Responses API output list as the authority.
 return texts.join("\n").trim().slice(0,2000);
}
export function safeHistory(rows = [], max = 12) {
 if (!Array.isArray(rows)) return [];
 return rows.slice(-max).filter(item => ["customer","assistant","user"].includes(item?.role))
  .map(item => ({
   role: item.role === "assistant" ? "assistant" : "user",
   content: String(item.text || item.content || "").trim().slice(0,400)
  })).filter(item => item.content);
}
export function providerError(status, code = "") {
 const normalized = String(code).toLowerCase();
 if (status === 401 || status === 403) return new NexOpenAIError("OPENAI_AUTH", "A chave da OpenAI foi recusada. Verifique a chave e as permissões do projeto.");
 if (normalized === "insufficient_quota" || normalized === "billing_hard_limit_reached")
  return new NexOpenAIError("OPENAI_BILLING", "Os créditos ou o limite de gastos da API OpenAI foram atingidos.");
 if (status === 429) return new NexOpenAIError("OPENAI_RATE_LIMIT", "A OpenAI limitou as solicitações temporariamente. Tente novamente.");
 if (normalized === "model_not_found" || status === 404)
  return new NexOpenAIError("OPENAI_MODEL", "O modelo da OpenAI não está disponível para este projeto.");
 if (status === 400 || status === 422) return new NexOpenAIError("OPENAI_REQUEST", "A OpenAI recusou a configuração da solicitação.");
 if (status >= 500) return new NexOpenAIError("OPENAI_SERVICE", "A OpenAI está temporariamente indisponível.");
 return new NexOpenAIError("OPENAI_ERROR", "Não foi possível gerar a resposta pela OpenAI.");
}
export async function requestOpenAI({ key, model, instructions, history = [], message, maxOutputTokens = 350, fetchImpl = fetch }) {
 const apiKey=String(key??"").trim();
 if (!hasApiKey(apiKey)) throw new NexOpenAIError("OPENAI_NOT_CONFIGURED",
  "O administrador precisa configurar a chave de integração NEXTDELIVERY_OPENAI_API_KEY nas configurações seguras do Next Delivery.");
 const system = String(instructions || "").trim().slice(0,12000);
 const userText = String(message || "").trim().slice(0,1500);
 if (!system || !userText) throw new NexOpenAIError("OPENAI_INPUT", "Contexto da solicitação incompleto.",400);
 const input = [...safeHistory(history), {role:"user",content:userText}];
 const body = {
  model:configuredModel(model),
  instructions:system,
  input,
  store:false,
  max_output_tokens:Math.min(700,Math.max(80,Number(maxOutputTokens)||350))
 };
 let response;
 // AbortController is supported by Deno and avoids depending on the optional
 // AbortSignal.timeout static function in hosted backend runtimes.
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),18000);
 try {
  response = await fetchImpl(API_URL, {
   method:"POST",
   headers:{"content-type":"application/json",authorization:"Bearer "+apiKey},
   body:JSON.stringify(body),
   redirect:"manual",
   signal:controller.signal
  });
 } catch(e) {
  if (controller.signal.aborted || e?.name === "TimeoutError" || e?.name === "AbortError")
   throw new NexOpenAIError("OPENAI_TIMEOUT","A OpenAI demorou para responder. Tente novamente.");
  throw new NexOpenAIError("OPENAI_NETWORK","Não foi possível conectar à OpenAI agora.",503,safeTransportDiagnostic(e));
 } finally {
  clearTimeout(timer);
 }
 if (!response?.ok) {
  let reason="";
  try {
   const raw = await response.text();
   // Never return or log provider details; only a recognized error code.
   if (raw.length <= 12000) reason = String(JSON.parse(raw)?.error?.code||"").slice(0,70);
  } catch {}
  throw providerError(response?.status||503,reason);
 }
 let data;
 try { data=await response.json(); }
 catch { throw new NexOpenAIError("OPENAI_RESPONSE_INVALID","A OpenAI retornou uma resposta inválida."); }
 if (data?.status && data.status !== "completed")
  throw new NexOpenAIError("OPENAI_INCOMPLETE","A resposta da OpenAI não foi concluída. Tente novamente.");
 const output=extractResponseText(data);
 if (!output) throw new NexOpenAIError("OPENAI_EMPTY","A OpenAI não retornou texto nesta tentativa.");
 return {text:output,model:configuredModel(model),usage:{
  input_tokens:Math.max(0,Number(data?.usage?.input_tokens||0)),
  output_tokens:Math.max(0,Number(data?.usage?.output_tokens||0))
 }};
}