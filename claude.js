'use strict';
/* 별도 주소의 앱이 본인 API 키로 클로드를 부른다. 공식 SDK(vendor/anthropic.js, @anthropic-ai/sdk 1.25.0)를 쓰고,
   claude.ai 안에서 쓰는 sample()과 같은 모양의 함수를 돌려준다. 키는 이 기기에서 api.anthropic.com으로만 간다. */
(root => {
  /* 이름, 100만 토큰당 달러(입력, 출력) */
  const MODELS = {'claude-opus-5-6': ['Opus 5.6', 4, 20], 'claude-sonnet-5-6': ['Sonnet 5.6', 2, 10], 'claude-haiku-5-5': ['Haiku 5.5', .1, .5]};
  const make = key => new root.ClaudeSDK.Anthropic({apiKey: key, dangerouslyAllowBrowser: true});
  function why(e, signal) {
    const A = root.ClaudeSDK.Anthropic;
    if ((signal && signal.aborted) || e instanceof A.APIUserAbortError) return 'cancelled';
    if (e instanceof A.AuthenticationError) return 'bad_key';
    if (e instanceof A.PermissionDeniedError || e instanceof A.NotFoundError) return 'no_model';
    if (e instanceof A.RateLimitError) return 'rate_limited';
    if (e instanceof A.APIError && e.status === 402) return 'no_credit';
    if (e instanceof A.BadRequestError) return 'bad_request';
    if (e instanceof A.APIConnectionError) return 'offline';
    return 'upstream_error';
  }
  /* 사진은 긴 변 1568픽셀로 줄여 JPEG로 보낸다 */
  async function picture(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode().catch(() => { throw {code: 'image_rejected'}; });
      const k = Math.min(1, 1568 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      return {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: c.toDataURL('image/jpeg', .86).split(',')[1]}};
    } finally { URL.revokeObjectURL(url); }
  }
  /* 쓸 수 있는 키인지 요금 없이 확인한다 */
  async function check(key, model) { try { await make(key).models.retrieve(model); return ''; } catch (e) { return why(e); } }

  function sampler(key, model, spend) {
    const client = make(key), m = MODELS[model] ? model : 'claude-opus-5-6', [, cin, cout] = MODELS[m];
    const paid = u => { if (u && spend) spend((u.input_tokens * cin + u.output_tokens * cout) / 1e6); };
    async function ask(input, o = {}) {
      const msgs = typeof input === 'string' ? [{role: 'user', content: input}] : input.map(x => ({role: x.role, content: x.content}));
      /* 맨 앞의 지침은 시스템 프롬프트로 옮긴다 */
      const system = msgs.length > 1 && msgs[0].role === 'user' && msgs[1].role === 'user' ? msgs.shift().content : undefined;
      if (o.images && o.images.length) { const last = msgs[msgs.length - 1]; last.content = [...await Promise.all([...o.images].map(picture)), {type: 'text', text: last.content}]; }
      const body = {model: m, max_tokens: 64000, thinking: {type: 'adaptive'}, output_config: {effort: 'medium'}, messages: msgs, ...(system ? {system} : {}),
        /* 안전 분류기가 잘못 막으면 서버가 다른 모델로 이어서 답한다 (Haiku는 지원하지 않는다) */
        ...(m.includes('haiku') ? {} : {betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'})};
      let text = '', stop = '';
      const read = async st => {
        const before = text ? text + '\n\n' : ''; let cur = '';
        for await (const ev of st) if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') { cur += ev.delta.text; text = before + cur; if (o.onText) o.onText({text, delta: ev.delta.text}); }
        const r = await st.finalMessage(); paid(r.usage); stop = r.stop_reason; return r;
      };
      try {
        if (o.tools && o.tools.length) {
          const run = client.beta.messages.toolRunner({...body, stream: true, max_iterations: 6, tools: o.tools.map(t => root.ClaudeSDK.betaTool({name: t.name, description: t.description, inputSchema: t.inputSchema, run: async x => { const r = await t.execute(x || {}); return typeof r === 'string' ? r : JSON.stringify(r); }}))}, {signal: o.signal});
          for await (const st of run) { const r = await read(st); if (r.content.some(b => b.type === 'tool_use') && r.stop_reason !== 'tool_use') break; }
        } else await read(client.beta.messages.stream(body, {signal: o.signal}));
      } catch (e) { if (e && e.code && typeof e.code === 'string' && !(e instanceof Error)) throw e; const code = why(e, o.signal); if (code === 'upstream_error' || code === 'bad_request') console.error('claude', e && e.status, e && e.type); throw {code, text: text || undefined}; }
      if (stop === 'refusal') throw {code: 'refused'};
      if (!text.trim()) throw {code: 'empty_completion'};
      return {text, truncated: stop === 'max_tokens'};
    }
    ask.limits = async () => ({images: {maxCount: 5, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif']}, tools: {maxCount: 8}});
    return ask;
  }
  root.SoloClaude = {MODELS, check, sampler};
})(self);
