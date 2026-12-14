const API_BASE=(process.env.OPENROUTER_BASE_URL||"https://openrouter.ai/api/v1").replace(/\/+$/,"");
export async function requestInvestigationTurn({model,messages,tools,maxTokens=1200}) {
 const key=process.env.OPENROUTER_API_KEY;
 if(!key)throw Object.assign(new Error("OPENROUTER_API_KEY is not configured on the server"),{status:503});
 const functions=(tools||[]).map(tool=>({type:"function",function:{name:tool.name,description:String(tool.description||"").slice(0,1000),parameters:tool.inputSchema||{type:"object",properties:{}}}}));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
 let response;
 try {
  response=await fetch(API_BASE+"/chat/completions",{method:"POST",signal:controller.signal,headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":process.env.OPENROUTER_SITE_URL||"https://rea.rekit.tech","X-Title":process.env.OPENROUTER_APP_NAME||"REA Control Center"},body:JSON.stringify({model,messages,tools:functions,tool_choice:"auto",parallel_tool_calls:false,max_tokens:Math.max(128,Math.min(2400,Number(maxTokens)||1200)),temperature:0.2,usage:{include:true}})});
 } catch(error) {throw Object.assign(new Error(error.name==="AbortError"?"OpenRouter request timed out":"Unable to reach OpenRouter: "+error.message),{status:504});}
 finally {clearTimeout(timer);}
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Object.assign(new Error(String(data.error?.message||"OpenRouter request failed").slice(0,500)),{status:response.status===429?429:502});
 const message=data.choices?.[0]?.message;
 if(!message)throw Object.assign(new Error("OpenRouter returned no assistant message"),{status:502});
 return {message:{role:"assistant",content:message.content||"",tool_calls:Array.isArray(message.tool_calls)?message.tool_calls:[]},usage:{promptTokens:Number(data.usage?.prompt_tokens||0),completionTokens:Number(data.usage?.completion_tokens||0),totalTokens:Number(data.usage?.total_tokens||0),costUsd:Number.isFinite(Number(data.usage?.cost))?Number(data.usage.cost):Number.isFinite(Number(data.usage?.cost_details?.upstream_inference_cost))?Number(data.usage.cost_details.upstream_inference_cost):null},finishReason:data.choices?.[0]?.finish_reason||null};
}
